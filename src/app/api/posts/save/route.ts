import { z } from "zod";
import { getPlayerId, updatePlayer } from "@/lib/player";

const schema = z.object({ key: z.string().regex(/^[\w.-]+\/[\w.-]+$/).max(80) });

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const saved = await updatePlayer(await getPlayerId(), (s) => {
    const i = s.saved.indexOf(parsed.data.key);
    if (i >= 0) s.saved.splice(i, 1);
    else s.saved.push(parsed.data.key);
    return i < 0;
  });
  return Response.json({ saved });
}
