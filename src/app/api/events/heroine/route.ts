import { z } from "zod";
import { todayKST } from "@/lib/events";
import { getPlayerId, updatePlayer } from "@/lib/player";
import { generateFeed } from "@/lib/social";
import { statsNear } from "@/lib/compat";
import { myStats } from "@/lib/sim";
import { findCharacter, patchCharacter } from "@/lib/store";

const schema = z.object({ characterId: z.string().min(1).max(64) });

// 오늘 이벤트에서 만난 새 인물을 히로인으로 만든 뒤 호출: 그 히로인과 맞팔이 된다.
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const playerId = await getPlayerId();
  const c = await findCharacter(parsed.data.characterId, playerId);
  if (!c || c.creatorId !== playerId) return Response.json({ error: "히로인을 찾을 수 없어요." }, { status: 404 });

  let stats: ReturnType<typeof myStats> | null = null;
  const out = await updatePlayer(playerId, (s) => {
    const day = s.days[todayKST()];
    if (!day || day.encounter.characterId || day.heroineId || !day.result || day.result === "bad") {
      return false;
    }
    day.heroineId = c.id;
    // 이벤트로 만나는 사람은 내 수준 근처 (외모·재력·학력·직업 차등)
    stats = statsNear(myStats(s), c.id, 10);
    const pick = day.encounter.choices[day.chosen!];
    s.memories[c.id] = `${day.encounter.title}: ${day.encounter.scene} 플레이어의 선택: "${pick.text}". 결과: ${day.encounter.outcomes[day.result]}`;
    // good이면 바로 맞팔, neutral이면 서로 알게 된 상태
    s.follows[c.id] = { status: day.result === "good" ? "mutual" : "met", since: Date.now() };
    s.affinity[c.id] = day.result === "good" ? 25 : 10;
    return s.follows[c.id].status;
  });
  if (!out) return Response.json({ error: "오늘 이벤트에서 히로인을 만들 수 있는 상태가 아니에요." }, { status: 409 });
  if (stats) await patchCharacter(c.id, { stats });
  // 새 히로인의 피드·하이라이트는 백그라운드로 만든다 (1분쯤 걸림)
  generateFeed(c, { posts: 3, highlights: 1 }).catch((err) => console.error("피드 생성 실패", err));
  return Response.json({ status: out });
}
