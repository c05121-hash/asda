import { advanceDay, loadClock } from "@/lib/clock";
import { dayOffset, todayKST } from "@/lib/events";
import { getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { deliverPending, settleDay } from "@/lib/sim";

// 하루 끝내기: 날짜를 하루 넘기고 정산(월급·투자 등)한다
export async function POST() {
  await loadClock();
  const id = await getPlayerId();
  const before = (await loadPlayer(id)).money ?? 0;
  await advanceDay();
  const today = todayKST();
  await settleDay(id, today);
  // 하루가 지났으니 예약된 반응도 하루만큼 당긴다
  await updatePlayer(id, (s) => {
    for (const p of s.pending ?? []) p.at -= 86_400_000;
  });
  await deliverPending(id);
  const after = (await loadPlayer(id)).money ?? 0;
  return Response.json({ today, dayOffset: dayOffset(), earned: after - before });
}
