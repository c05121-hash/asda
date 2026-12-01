import { getPlayerId, updatePlayer } from "@/lib/player";

// 서버가 대신 받아 둔 DM(선디엠, 스토리 답장, 이별 통보 등)을 꺼내고 비운다
export async function POST(_req: Request, ctx: RouteContext<"/api/dm/[id]">) {
  const { id } = await ctx.params;
  const msgs = await updatePlayer(await getPlayerId(), (s) => {
    const m = s.inbox[id] ?? [];
    delete s.inbox[id];
    return m;
  });
  return Response.json({ messages: msgs });
}
