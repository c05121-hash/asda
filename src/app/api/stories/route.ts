import { connection } from "next/server";
import { todayKST } from "@/lib/events";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { ensureDailyStories, isGenerating, listStories, CONDITION_LABEL } from "@/lib/social";
import { findCharacter } from "@/lib/store";

// 오늘 올라온 스토리. 처음 부르면 오늘 일어난 일에 맞춰 백그라운드로 만들기 시작한다.
export async function GET() {
  await connection();
  const date = todayKST();
  ensureDailyStories(date);
  const playerId = await getPlayerId();
  const player = await loadPlayer(playerId);
  const stories = [];
  for (const s of await listStories(date)) {
    const c = await findCharacter(s.characterId, playerId);
    if (!c) continue;
    stories.push({
      id: s.id,
      characterId: c.id,
      name: c.name,
      avatar: c.imageUrl,
      image: s.image,
      caption: s.caption,
      condition: CONDITION_LABEL[s.condition],
      createdAt: s.createdAt,
      liked: player.likes.includes(s.id),
      canReply: player.follows[c.id]?.status === "mutual",
    });
  }
  return Response.json({ date, stories, generating: isGenerating(date) }, { headers: { "Cache-Control": "no-store" } });
}
