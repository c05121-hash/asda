import { HarmBlockThreshold, HarmCategory, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import { clampAffinity, describeProfile, getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { getGemini, getModel } from "@/lib/gemini";
import { buildSystemInstruction, splitMeta } from "@/lib/prompt";
import { findCharacter } from "@/lib/store";

const MAX_HISTORY = 40;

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
    .max(500),
  // 스토리에 답장하는 경우 그 스토리 내용
  story: z.string().max(600).optional(),
});

// 성인 캐릭터는 성적 표현 필터를 끈다. 위험 행위(DANGEROUS_CONTENT)는 항상 기본 차단 유지.
// Google의 정책상 끌 수 없는 필터(아동 안전 등)는 이 설정과 관계없이 동작한다.
function safetyFor(isAdult: boolean) {
  return [
    {
      category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
      threshold: isAdult ? HarmBlockThreshold.OFF : HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
    },
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: isAdult ? HarmBlockThreshold.OFF : HarmBlockThreshold.BLOCK_ONLY_HIGH },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
  ];
}

/**
 * 응답은 NDJSON 스트림:
 *   {"d":"글자 조각"} ... (메타 줄은 빼고 보냄)
 *   {"done":true,"text":"최종 본문","affinityDelta":n,"affinity":n,"photo":{kind,scene}|null,"story":bool}
 */
export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }
  const { characterId, messages, story } = parsed.data;

  const playerId = await getPlayerId();
  const character = await findCharacter(characterId, playerId);
  if (!character) {
    return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
  }
  // DM은 맞팔인 사이에서만
  const player = await loadPlayer(playerId);
  if (player.follows[characterId]?.status !== "mutual") {
    return Response.json({ error: "서로 팔로우한 사이에서만 DM을 보낼 수 있어요." }, { status: 403 });
  }
  const affinity = player.affinity[characterId] ?? 20;
  const last = messages[messages.length - 1];
  // 샘플 단계: 사용자별 메시지 한도 없음. 한 번에 보내는 글자 수만 제한.
  if (last.role !== "user" || !last.content.trim() || last.content.length > 2000) {
    return Response.json({ error: "메시지는 2,000자까지 보낼 수 있습니다." }, { status: 400 });
  }

  // TODO(3단계): 오래된 메시지는 요약으로 대체
  const history = messages.slice(-MAX_HISTORY);
  const contents = [
    { role: "model" as const, parts: [{ text: character.greeting }] },
    ...history.map((m) => ({
      role: m.role,
      parts: [{ text: m.image ? `${m.content}\n(사진을 보냄)`.trim() : m.content || "(사진을 보냄)" }],
    })),
  ];

  let stream: AsyncGenerator<{ text?: string }>;
  try {
    stream = await getGemini().models.generateContentStream({
      model: getModel(),
      contents,
      config: {
        systemInstruction: buildSystemInstruction(character, {
          affinity,
          memory: player.memories[characterId],
          player: describeProfile(player.profile),
          story,
        }),
        temperature: 0.9,
        // 캐릭터 대화는 빠른 응답이 중요해서 생각(thinking)을 최소로 둔다
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        maxOutputTokens: 2048,
        abortSignal: req.signal,
        safetySettings: safetyFor(character.isAdult),
      },
    });
  } catch (err) {
    console.error("Gemini 호출 실패", err);
    const status = (err as { status?: number }).status === 429 ? 429 : 502;
    const error =
      status === 429
        ? "지금 대화 요청이 많아요. 잠시 후 다시 보내 주세요."
        : "캐릭터가 답하지 못했어요. 잠시 후 다시 보내 주세요.";
    return Response.json({ error }, { status });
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
        const meta = splitMeta(full);
        // 호감도 변화는 서버에 기록 (브라우저가 조작할 수 없게)
        const next = await updatePlayer(playerId, (st) => {
          st.affinity[characterId] = clampAffinity((st.affinity[characterId] ?? affinity) + meta.affinity);
          return st.affinity[characterId];
        });
        // 사진 규칙을 서버에서도 강제: 20 미만은 사진 없음, 50 미만은 전신 사진 대신 항공샷
        let photo = meta.photo;
        if (affinity < 20) photo = null;
        else if (affinity < 50 && photo?.kind === "ootd_full") photo = { ...photo, kind: "ootd_top" };
        controller.enqueue(
          line({ done: true, text: meta.body, affinityDelta: meta.affinity, affinity: next, photo, story: Boolean(photo && meta.story) }),
        );
      } catch (err) {
        if (!req.signal.aborted) console.error("스트리밍 중단", err);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
