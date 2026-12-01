import { after } from "next/server";
import { z } from "zod";
import { loadClock } from "@/lib/clock";
import { isAdultPlace } from "@/lib/gifts";
import { todayKST } from "@/lib/events";
import { clampAffinity, getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { compatFor, notify, scheduleAfterDate } from "@/lib/sim";
import { findCharacter } from "@/lib/store";

// 약속한 날 데이트하러 가기
export async function POST(req: Request) {
  const parsed = z.object({ id: z.string().max(20) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  await loadClock();
  const playerId = await getPlayerId();
  const plan = (await loadPlayer(playerId)).dates?.find((d) => d.id === parsed.data.id);
  if (!plan || plan.status !== "accepted" || plan.date !== todayKST()) return Response.json({ error: "오늘 약속이 아니에요." }, { status: 400 });
  const c = await findCharacter(plan.charId, playerId);
  if (!c) return Response.json({ error: "없는 사람이에요." }, { status: 404 });
  const res = await updatePlayer(playerId, (s) => {
    const d = s.dates?.find((x) => x.id === plan.id);
    if (!d) return null;
    d.status = "done";
    const cp = compatFor(c, s);
    const delta = Math.round((6 + Math.random() * 8) * cp.boost);
    s.affinity[c.id] = clampAffinity((s.affinity[c.id] ?? 0) + delta);
    const what = isAdultPlace(plan.place) ? "모텔에서 단둘이 밤을 보냈다" : `같이 ${plan.place} 데이트를 했다`;
    s.memories[c.id] = `${s.memories[c.id] ? `${s.memories[c.id]} ` : ""}${plan.date}에 ${what}.`.slice(-600);
    notify(s, { kind: "dm", text: `${c.name}님과 ${plan.place} 데이트를 했어요.`, charId: c.id });
    return { delta, affinity: s.affinity[c.id], charId: c.id, place: plan.place };
  });
  after(() => scheduleAfterDate(playerId, c, plan.place).catch((e) => console.error("데이트 후 DM 실패", e)));
  return Response.json(res ?? { error: "약속을 찾지 못했어요." });
}
