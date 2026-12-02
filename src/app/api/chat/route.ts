import { z } from "zod";
import { canNudge } from "@/lib/chatIndex";
import { readDmLog } from "@/lib/dmLog";
import { prepareReply } from "@/lib/dmReply";
import { getGemini, getModel } from "@/lib/gemini";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { findCharacter } from "@/lib/store";

const bodySchema = z.object({
  characterId: z.string().min(1).max(64),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "model"]),
        content: z.string().max(4000),
        image: z.string().optional(),
      }),
    )
    .min(1)
    // 기록이 길어도 막히지 않게: 받기는 넉넉히, 모델에는 최근 40개만 (예전엔 500개를 넘으면 전송이 막혔다)
    .max(5000)
    .transform((a) => a.slice(-40)),
  /** 같은 요청을 다시 보냈을 때 한 번만 처리하기 위한 ID (호감도가 두 번 오르지 않게) */
  requestId: z.string().max(80).optional(),
  // 스토리에 답장하는 경우 그 스토리 내용
  story: z.string().max(600).optional(),
  // 사용자가 말이 없을 때 캐릭터가 먼저 보내는 메시지
  //  idle: 대화가 끊김 → 지금 하는 일을 말하거나 일상 사진 / typing: 입력 중이다가 지움 → "자?" 같은 반응
  nudge: z.enum(["idle", "typing"]).optional(),
});

/**
 * 화면이 열려 있을 때 바로 받는 답장 (주로 먼저 말 걸기). 내가 보낸 메시지에 대한 답장은
 * 답장 계획(/api/dm/[id]/plan)에 따라 서버가 정한 시각에 보낸다.
 * 응답은 NDJSON 스트림:
 *   {"d":"글자 조각"} ... (메타 줄은 빼고 보냄)
 *   {"done":true,"text":"최종 본문","affinityDelta":n,"affinity":n,"photo":{kind,scene}|null,"story":bool}
 */
export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const { characterId, messages, story, nudge, requestId } = parsed.data;
  if (requestId) {
    const seen = ((globalThis as unknown as { __darakChatReq?: Map<string, number> }).__darakChatReq ??= new Map());
    const now = Date.now();
    for (const [k, t] of seen) if (now - t > 10 * 60_000) seen.delete(k);
    if (seen.has(requestId)) return Response.json({ error: "이미 처리한 요청이에요.", duplicate: true }, { status: 409 });
    seen.set(requestId, now);
  }

  const playerId = await getPlayerId();
  const character = await findCharacter(characterId, playerId);
  if (!character) return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
  const player = await loadPlayer(playerId);
  const status = player.follows[characterId]?.status;
  const stranger = status !== "mutual" && status !== "request_in";
  const affinity = player.affinity[characterId] ?? (stranger ? 10 : 20);
  const last = messages[messages.length - 1];
  // 샘플 단계: 사용자별 메시지 한도 없음. 한 번에 보내는 글자 수만 제한.
  // 먼저 말 걸기는 조건이 안 맞으면 조용히 넘어간다 (엉뚱한 오류 문구 대신). 서버 기록으로 같은 규칙을 다시 확인
  if (nudge) {
    const log = await readDmLog(playerId, characterId);
    if (affinity < 20 || (log.length > 0 && !canNudge(log))) {
      return new Response(JSON.stringify({ done: true, skipped: true, text: "", affinityDelta: 0, affinity, photo: null, story: false }) + "\n", { headers: { "Content-Type": "application/x-ndjson; charset=utf-8" } });
    }
  } else if (last.role !== "user" || !last.content.trim() || last.content.length > 2000) {
    return Response.json({ error: "메시지는 2,000자까지 보낼 수 있습니다." }, { status: 400 });
  }
  // 답장 텀: 정해 둔 답장 시각 전에는 답하지 않는다
  const plan = player.replyPlans?.[characterId];
  if (!nudge && plan && plan.replyAt > Date.now() + 3000) {
    return Response.json({ error: "아직 답장할 때가 아니에요.", replyAt: plan.replyAt }, { status: 425 });
  }

  const ndjson = { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" };
  const prep = await prepareReply({ playerId, character, messages, story, nudge, planRev: plan?.rev });
  if (prep.kind === "ignored") {
    return new Response(JSON.stringify({ done: true, ignored: true, text: "", affinityDelta: 0, affinity: prep.affinity, photo: null, story: false }) + "\n", { headers: ndjson });
  }

  let stream: AsyncGenerator<{ text?: string }>;
  try {
    stream = await getGemini().models.generateContentStream({ model: getModel(), contents: prep.contents, config: { ...prep.config, abortSignal: req.signal } });
  } catch (err) {
    console.error("Gemini 호출 실패", err);
    const code = (err as { status?: number }).status === 429 ? 429 : 502;
    const error = code === 429 ? "지금 대화 요청이 많아요. 잠시 후 다시 보내 주세요." : "캐릭터가 답하지 못했어요. 잠시 후 다시 보내 주세요.";
    return Response.json({ error }, { status: code });
  }

  const encoder = new TextEncoder();
  const line = (o: unknown) => encoder.encode(JSON.stringify(o) + "\n");
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let full = "";
      let sent = 0;
      try {
        for await (const chunk of stream) {
          if (!chunk.text) continue;
          full += chunk.text;
          // "<<" 이후(메타 줄)는 보내지 않는다. 경계가 조각 사이에 걸칠 수 있어 마지막 1글자는 보류.
          const cut = full.indexOf("<<");
          const safeEnd = cut >= 0 ? cut : Math.max(sent, full.length - 1);
          if (safeEnd > sent) {
            controller.enqueue(line({ d: full.slice(sent, safeEnd) }));
            sent = safeEnd;
          }
        }
        // 끝까지 받은 답장만 확정한다 (호감도·사진·연인 전환 등은 finish 안에서만 일어난다)
        controller.enqueue(line({ done: true, ...(await prep.finish(full)) }));
      } catch (err) {
        // 중간에 끊긴 답장은 확정하지 않는다: 화면은 error 줄을 보고 일부 글자를 버린다
        if (req.signal.aborted) return;
        console.error("스트리밍 중단", err);
        try {
          controller.enqueue(line({ error: full ? "interrupted" : "model_failed" }));
        } catch {}
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, { headers: ndjson });
}
