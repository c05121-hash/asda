import { getPlayerId, updatePlayer } from "@/lib/player";

// 서버가 대신 받아 둔 DM(선디엠, 스토리 답장, 이별 통보 등)을 꺼내고 비운다.
// 대화방을 열었으니 이 사람이 보낸 DM 알림도 읽음으로 바꾼다 (읽었는데 알림 배지가 계속 남지 않게).
export async function POST(_req: Request, ctx: RouteContext<"/api/dm/[id]">) {
  const { id } = await ctx.params;
  const msgs = await updatePlayer(await getPlayerId(), (s) => {
    const m = s.inbox[id] ?? [];
    delete s.inbox[id];
    for (const n of s.notifications) if (n.charId === id && n.kind === "dm") n.read = true;
    return m;
  });
  return Response.json({ messages: msgs });
}
