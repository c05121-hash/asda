import { getPlayerId, updatePlayer } from "@/lib/player";
import { after } from "next/server";
import { followsBack, scheduleHello } from "@/lib/sim";
import { findCharacter } from "@/lib/store";

// 팔로우: 누구에게나 할 수 있다. 만난 적 있거나, 외모가 아주 좋거나, 이상형에 맞으면 바로 맞팔.
// 아니면 요청 상태로 남고, 이벤트에서 마음에 드는 행동을 하면 맞팔해 준다.
export async function POST(_req: Request, ctx: RouteContext<"/api/follow/[id]">) {
  const { id } = await ctx.params;
  const playerId = await getPlayerId();
  const c = await findCharacter(id, playerId);
  if (!c) return Response.json({ error: "없는 사람이에요." }, { status: 404 });
  return updatePlayer(playerId, (s) => {
    const f = s.follows[id];
    if (f?.status === "mutual") return Response.json({ status: "mutual" });
    const met = f ? (f.status === "requested" ? f.met !== false : true) : false;
    const back = followsBack(c, s);
    s.follows[id] = { status: back ? "mutual" : "requested", since: Date.now(), met, ...(f?.refused && !back ? { refused: true } : {}) };
    if (s.follows[id].status === "mutual") after(() => scheduleHello(playerId, c).catch((e) => console.error("먼저 DM 예약 실패", e)));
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
