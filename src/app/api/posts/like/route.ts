import { z } from "zod";
import { clampAffinity, getPlayerId, updatePlayer } from "@/lib/player";

const schema = z.object({ key: z.string().regex(/^[\w.-]+\/[\w.-]+$/).max(80) });

// 게시물 좋아요 켜고 끄기. 맞팔인 사람 게시물에 처음 누르면 호감도 +1
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const { key } = parsed.data;
  const charId = key.split("/")[0];
  const out = await updatePlayer(await getPlayerId(), (s) => {
    const i = s.postLikes.indexOf(key);
    if (i >= 0) {
      s.postLikes.splice(i, 1);
      return { liked: false, delta: 0 };
    }
    s.postLikes.push(key);
    let delta = 0;
    if (charId !== "me" && s.follows[charId]?.status === "mutual") {
      delta = 1;
      s.affinity[charId] = clampAffinity((s.affinity[charId] ?? 20) + 1);
    }
    return { liked: true, delta };
  });
  return Response.json(out);
}
