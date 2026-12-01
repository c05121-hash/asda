import { getPlayerId, updatePlayer } from "@/lib/player";
import { findCharacter } from "@/lib/store";

// 팔로우 요청: 이벤트에서 한 번이라도 만난(met) 사람에게만 보낼 수 있다.
// 상대가 맞팔해 주는 건 오직 이벤트에서 맞는 행동을 했을 때다.
export async function POST(_req: Request, ctx: RouteContext<"/api/follow/[id]">) {
  const { id } = await ctx.params;
  const playerId = await getPlayerId();
  if (!(await findCharacter(id, playerId))) return Response.json({ error: "없는 사람이에요." }, { status: 404 });
  return updatePlayer(playerId, (s) => {
    const f = s.follows[id];
    if (!f) return Response.json({ error: "아직 만난 적 없는 사람이에요. 이벤트에서 먼저 만나 보세요." }, { status: 403 });
    if (f.status === "met") s.follows[id] = { status: "requested", since: Date.now() };
    // 상대가 이미 나를 팔로우하거나 먼저 DM을 보냈다면 바로 맞팔
    if (f.status === "follower" || f.status === "request_in") s.follows[id] = { status: "mutual", since: Date.now() };
    return Response.json({ status: s.follows[id].status });
  });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/follow/[id]">) {
  const { id } = await ctx.params;
  return updatePlayer(await getPlayerId(), (s) => {
    const f = s.follows[id];
    // 언팔로우하면 맞팔도 풀리고 '만난 적 있음'으로 돌아간다
    if (f) s.follows[id] = { status: "met", since: Date.now() };
    return Response.json({ status: s.follows[id]?.status ?? null });
  });
}
