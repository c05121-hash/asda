import { z } from "zod";
import { getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { planReply, replyGap } from "@/lib/replyTiming";
import { appendDmLog } from "@/lib/dmLog";
import { findCharacter } from "@/lib/store";

const schema = z.object({
  peek: z.boolean().optional(),
  /** 최근 대화 (서버가 답장 시각에 이걸로 답장을 만든다) */
  messages: z
    .array(z.object({ id: z.string().max(80).optional(), at: z.number().optional(), role: z.enum(["user", "model"]), content: z.string().max(4000), image: z.string().max(300).optional(), imageNote: z.string().max(300).optional() }))
    .max(60)
    .optional(),
  /** 스토리 답장이면 그 스토리 내용 */
  story: z.string().max(600).optional(),
});

// 답장 계획: 내가 DM을 보내면 상대가 언제 읽고 언제 답할지 정하고, 그때 쓸 대화를 맡겨 둔다.
//   {peek: true}  → 지금 있는 계획만 돌려준다 (대화방을 열 때)
//   {messages}    → 계획이 없으면 새로 세운다. 이미 있으면 대화만 늘리고 답장 시각을 메시지 수만큼 늦춘다
// 답장은 시각이 되면 서버가 만들어 받은 편지함에 넣는다 (화면을 보고 있든 말든).
export async function POST(req: Request, ctx: RouteContext<"/api/dm/[id]">) {
  const { id } = await ctx.params;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const { peek, messages, story } = parsed.data;
  const playerId = await getPlayerId();
  const view = (p: { readAt: number; replyAt: number } | null | undefined) => (p ? { readAt: p.readAt, replyAt: p.replyAt } : null);
  if (peek || !messages?.length) {
    const s = await loadPlayer(playerId);
    return Response.json({ plan: view(s.replyPlans?.[id]), now: Date.now() });
  }
  const c = await findCharacter(id, playerId);
  if (!c) return Response.json({ error: "상대를 찾을 수 없어요." }, { status: 404 });
  // 서버 기록에도 남긴다 (같은 메시지는 한 번만)
  await appendDmLog(playerId, id, messages.filter((m) => m.at).map((m) => ({ ...m, at: m.at! }))).catch((e) => console.error("DM 기록 저장 실패", e));
  const history = messages.slice(-40).map(({ role, content, image, imageNote }) => ({ role, content, image, imageNote }));
  const plan = await updatePlayer(playerId, (s) => {
    const now = Date.now();
    const cur = s.replyPlans?.[id];
    if (!cur) {
      const p = { ...planReply(c, s, history, now), history, story, rev: 0 };
      (s.replyPlans ??= {})[id] = p;
      return p;
    }
    // 이미 계획이 있다: 새 메시지만큼 늦춘다
    const before = cur.history?.length ?? 0;
    const added = Math.max(1, history.length - before);
    cur.history = history;
    if (story) cur.story = story;
    cur.rev = (cur.rev ?? 0) + 1;
    if (now < cur.readAt) {
      // 아직 안 읽음: 읽을 때 한꺼번에 읽으니, 읽은 뒤 걸리는 시간만 다시 계산
      cur.replyAt = cur.readAt + replyGap(0, history);
    } else {
      // 이미 읽고 답장을 쓰던 중: 대화방을 보고 있으니 새 메시지도 곧 읽고, 그만큼 더 걸린다
      cur.readAt = now + 1500;
      cur.replyAt = Math.max(cur.replyAt, now) + Math.round(replyGap(added, history) * 0.6);
    }
    return cur;
  });
  return Response.json({ plan: view(plan), now: Date.now() });
}
