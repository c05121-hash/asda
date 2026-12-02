import { z } from "zod";
import { generateEncounter } from "@/lib/encounter";
import { activitiesFor, dayNumber, EVENT_START, todayKST } from "@/lib/events";
import { getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";

const schema = z.object({ activity: z.string() });

// 오늘의 활동을 골라 이벤트를 시작한다. 하루에 한 번.
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  const date = todayKST();
  if (!parsed.success || !activitiesFor(date).some((a) => a.id === parsed.data.activity)) {
    return Response.json({ error: "오늘 고를 수 있는 활동이 아니에요." }, { status: 400 });
  }
  if (date < EVENT_START) return Response.json({ error: "이벤트는 12월 1일부터 시작해요." }, { status: 400 });

  const playerId = await getPlayerId();
  const current = await loadPlayer(playerId);
  if (!current.profile) return Response.json({ error: "프로필을 먼저 만들어 주세요." }, { status: 403 });
  if (current.days[date]) return Response.json({ error: "오늘 이벤트는 이미 시작했어요." }, { status: 409 });

  let encounter;
  try {
    encounter = await generateEncounter(parsed.data.activity, current, dayNumber(date));
  } catch (err) {
    console.error("이벤트 생성 실패", err);
    return Response.json({ error: "이벤트를 만들지 못했어요. 다시 시도해 주세요." }, { status: 502 });
  }

  await updatePlayer(playerId, (s) => {
    if (!s.days[date]) s.days[date] = { encounter };
  });
  return Response.json({
    date,
    title: encounter.title,
    scene: encounter.scene,
    choices: encounter.choices.map((c) => ({ text: c.text })),
    characterId: encounter.characterId,
  });
}

// 개발 중 테스트용: 오늘 이벤트 다시 하기
export async function DELETE() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_EVENT_RESET !== "true") {
    return new Response(null, { status: 404 });
  }
  await updatePlayer(await getPlayerId(), (s) => {
    delete s.days[todayKST()];
  });
  return new Response(null, { status: 204 });
}
