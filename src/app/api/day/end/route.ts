import { z } from "zod";
import { advanceDay, loadClock } from "@/lib/clock";
import { dayOffset, todayKST } from "@/lib/events";
import { getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { deliverPending, settleDay } from "@/lib/sim";

// 하루 끝내기: 공용 날짜를 하루 넘기고 정산(월급·투자 등)한다.
// 날짜는 모두가 함께 쓰는 세계 시간(기획 그대로). 다만 두 번 눌리거나 여러 명이 동시에 눌러도 하루만 넘어가게:
// 화면이 보던 날짜(from)가 지금 서버 날짜와 같을 때만 넘기고, 넘기기 전체를 하나의 잠금으로 처리한다.
// 정산은 플레이어마다 날짜별로 한 번(settledOn)이라 월급·투자가 두 번 들어가지 않는다.
const schema = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
const g = globalThis as unknown as { __darakDayEndLock?: Promise<unknown> };

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  const from = parsed.success ? parsed.data.from : undefined;
  const id = await getPlayerId();
  const run = (g.__darakDayEndLock ?? Promise.resolve()).then(async () => {
    await loadClock();
    const before = (await loadPlayer(id)).money ?? 0;
    // 이미 다른 요청이 이 날을 넘겼으면 또 넘기지 않는다
    const advanced = !from || from === todayKST();
    if (advanced) await advanceDay();
    const today = todayKST();
    await settleDay(id, today);
    if (advanced) {
      // 하루가 지났으니 예약된 반응도 하루만큼 당긴다
      await updatePlayer(id, (s) => {
        for (const p of s.pending ?? []) p.at -= 86_400_000;
      });
    }
    await deliverPending(id);
    const after = (await loadPlayer(id)).money ?? 0;
    return { today, dayOffset: dayOffset(), earned: after - before, advanced };
  });
  g.__darakDayEndLock = run.catch(() => {});
  return Response.json(await run);
}
