import { z } from "zod";
import { todayKST } from "@/lib/events";
import { linkHeroine } from "@/lib/heroine";
import { getPlayerId } from "@/lib/player";
import { generateFeed } from "@/lib/social";
import { findCharacter, patchCharacter } from "@/lib/store";

const schema = z.object({ characterId: z.string().min(1).max(64), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

// 예전 흐름(캐릭터를 먼저 만든 뒤 이벤트에 잇기)용. 새 흐름은 /api/characters에 eventDate를 같이 보내서 한 번에 처리한다.
// 날짜는 이벤트가 열린 날짜로 받는다 (만드는 도중 공용 날짜가 넘어가도 원래 이벤트에 붙게)
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const playerId = await getPlayerId();
  const c = await findCharacter(parsed.data.characterId, playerId);
  if (!c || c.creatorId !== playerId) return Response.json({ error: "히로인을 찾을 수 없어요." }, { status: 404 });
  const out = await linkHeroine(playerId, c, parsed.data.date ?? todayKST());
  if (!out.ok) {
    console.warn("[히로인 연결 실패]", playerId, parsed.data.date, out.error);
    return Response.json({ error: out.error }, { status: out.status });
  }
  if (out.stats) {
    await patchCharacter(c.id, { stats: out.stats });
    generateFeed(c, { posts: 3, highlights: 1 }).catch((err) => console.error("피드 생성 실패", err));
  }
  return Response.json({ status: out.status });
}
