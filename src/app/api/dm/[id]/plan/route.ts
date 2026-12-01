import { getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { planReply } from "@/lib/replyTiming";
import { findCharacter } from "@/lib/store";

// 답장 계획: 내가 DM을 보내면 상대가 언제 읽고 언제 답할지 정한다.
//   POST {peek: true} → 지금 있는 계획만 돌려준다 (대화방을 열 때)
//   POST {}           → 계획이 없으면 새로 세운다. 이미 있으면(아직 답하기 전) 그대로 둔다: 여러 개 보내도 한 번에 읽고 답한다
export async function POST(req: Request, ctx: RouteContext<"/api/dm/[id]">) {
  const { id } = await ctx.params;
  const { peek } = ((await req.json().catch(() => ({}))) ?? {}) as { peek?: boolean };
  const playerId = await getPlayerId();
  if (peek) {
    const s = await loadPlayer(playerId);
    return Response.json({ plan: s.replyPlans?.[id] ?? null, now: Date.now() });
  }
  const c = await findCharacter(id, playerId);
  if (!c) return Response.json({ error: "상대를 찾을 수 없어요." }, { status: 404 });
  const plan = await updatePlayer(playerId, (s) => {
    const cur = s.replyPlans?.[id];
    if (cur) return cur;
    const p = planReply(c, s);
    (s.replyPlans ??= {})[id] = p;
    return p;
  });
  return Response.json({ plan, now: Date.now() });
}
