import { todayKST } from "@/lib/events";
import { clampAffinity, getPlayerId, updatePlayer } from "@/lib/player";
import { listStories } from "@/lib/social";

// 스토리 좋아요: 맞팔인 사이면 호감도 +1 (스토리마다 한 번)
export async function POST(_req: Request, ctx: RouteContext<"/api/stories/[id]/like">) {
  const { id } = await ctx.params;
  const story = (await listStories(todayKST())).find((s) => s.id === id);
  if (!story) return Response.json({ error: "스토리가 사라졌어요." }, { status: 404 });
  const out = await updatePlayer(await getPlayerId(), (s) => {
    if (s.likes.includes(id)) return { liked: true, delta: 0 };
    s.likes.push(id);
    if (s.follows[story.characterId]?.status !== "mutual") return { liked: true, delta: 0 };
    s.affinity[story.characterId] = clampAffinity((s.affinity[story.characterId] ?? 20) + 1);
    return { liked: true, delta: 1 };
  });
  return Response.json(out);
}
