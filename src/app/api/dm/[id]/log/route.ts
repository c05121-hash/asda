import { z } from "zod";
import { appendDmLog, readDmLog } from "@/lib/dmLog";
import { getPlayerId } from "@/lib/player";

type Ctx = { params: Promise<{ id: string }> };

// 서버 DM 기록: 대화방을 열 때 브라우저 기록과 합치고, 브라우저에만 있던 예전 기록은 서버로 옮긴다.
export async function GET(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const limit = Math.min(3000, Math.max(1, Number(new URL(req.url).searchParams.get("limit")) || 500));
  const all = await readDmLog(await getPlayerId(), id);
  return Response.json({ messages: all.slice(-limit), total: all.length }, { headers: { "Cache-Control": "no-store" } });
}

const msg = z.object({
  id: z.string().max(80).optional(),
  role: z.enum(["user", "model"]),
  content: z.string().max(4000),
  at: z.number(),
  image: z.string().max(300).optional(),
  imageNote: z.string().max(300).optional(),
  noReply: z.boolean().optional(),
});
// 한 번에 최대 500개씩 (기록이 길어도 나눠서 올린다)
const schema = z.object({ messages: z.array(msg).max(500) });

export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "기록 형식이 올바르지 않습니다." }, { status: 400 });
  const added = await appendDmLog(await getPlayerId(), id, parsed.data.messages);
  return Response.json({ added });
}
