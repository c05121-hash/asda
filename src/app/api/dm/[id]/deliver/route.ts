import { deliverReply } from "@/lib/dmReply";
import { getPlayerId } from "@/lib/player";

// 대화방이 열려 있을 때 답장 시각이 되면 부른다: 서버가 아직 안 보냈으면 지금 만들고, 다 되면 끝난다.
// 받은 답장은 POST /api/dm/[id]로 가져간다.
export async function POST(_req: Request, ctx: RouteContext<"/api/dm/[id]">) {
  const { id } = await ctx.params;
  await deliverReply(await getPlayerId(), id);
  return Response.json({ ok: true });
}
