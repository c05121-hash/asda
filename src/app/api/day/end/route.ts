import { advanceDay, loadClock } from "@/lib/clock";
import { dayOffset, todayKST } from "@/lib/events";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { settleDay } from "@/lib/sim";

// 하루 끝내기: 날짜를 하루 넘기고 정산(월급·투자 등)한다
export async function POST() {
  await loadClock();
  const id = await getPlayerId();
  const before = (await loadPlayer(id)).money ?? 0;
  await advanceDay();
  const today = todayKST();
  await settleDay(id, today);
  const after = (await loadPlayer(id)).money ?? 0;
  return Response.json({ today, dayOffset: dayOffset(), earned: after - before });
}
