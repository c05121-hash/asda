import { z } from "zod";
import { builtinCharacters } from "@/lib/characters";
import { generateFeed } from "@/lib/social";

// 개발용: 기본 캐릭터의 피드·하이라이트를 다시 만든다 (public/characters/<id>/feed.json).
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const parsed = z.object({ id: z.string() }).safeParse(await req.json().catch(() => null));
  const c = builtinCharacters.find((b) => b.id === parsed.data?.id);
  if (!c) return Response.json({ error: "없는 캐릭터" }, { status: 404 });
  const feed = await generateFeed(c);
  return Response.json(feed);
}
