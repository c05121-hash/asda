import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ADULT_DATE_PLACES, DATE_DAYS, DATE_PLACES, isAdultPlace } from "@/lib/gifts";
import { todayKST } from "@/lib/events";
import { loadClock } from "@/lib/clock";
import { getPlayerId, updatePlayer } from "@/lib/player";
import { compatFor, followsBack } from "@/lib/sim";
import { findCharacter } from "@/lib/store";

const schema = z.object({ characterId: z.string().min(1).max(64), days: z.number().int(), place: z.enum([...DATE_PLACES, ...ADULT_DATE_PLACES]) });

// 데이트 신청: 호감도·궁합으로 받아 줄지 정한다. 받으면 그날 만나러 갈 수 있다
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  const day = parsed.success ? DATE_DAYS.find(([d]) => d === parsed.data.days) : undefined;
  if (!parsed.success || !day) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  await loadClock();
  const playerId = await getPlayerId();
  const c = await findCharacter(parsed.data.characterId, playerId);
  if (!c) return Response.json({ error: "없는 사람이에요." }, { status: 404 });
  const today = todayKST();
  const date = new Date(Date.parse(`${today}T00:00:00Z`) + day[0] * 86_400_000).toISOString().slice(0, 10);
  const adultPlace = isAdultPlace(parsed.data.place);
  return updatePlayer(playerId, (s) => {
    if (adultPlace && !s.adult) return Response.json({ error: "19세 이상 확인을 켠 계정만 신청할 수 있어요. (설정 → 성인 전용 콘텐츠)" }, { status: 403 });
    const aff = s.affinity[c.id] ?? 0;
    const cp = compatFor(c, s);
    const partner = s.partners.includes(c.id);
    // 모텔은 연인이거나 아주 가까운 사이일 때만 받아 준다
    const chance = adultPlace
      ? partner ? (aff >= 60 ? 0.9 : 0.6) : aff >= 85 ? 0.5 : aff >= 70 ? 0.2 : 0.03
      : partner ? 0.95 : aff >= 50 ? 0.85 : aff >= 30 ? 0.35 + cp.score / 250 : followsBack(c, s) ? 0.3 : 0.08;
    const accepted = Math.random() < chance;
    if (accepted) (s.dates ??= []).push({ id: randomUUID().slice(0, 8), charId: c.id, name: c.name, date, place: parsed.data.place, status: "accepted" });
    (s.actions ??= {})[c.id] = {
      kind: "date",
      at: Date.now(),
      text: adultPlace
        ? `[데이트 신청] 사용자가 ${day[1]} 모텔에 같이 가자고 했습니다(성인끼리의 은밀한 데이트 제안). 당신은 ${accepted ? "부끄러워하거나 설레하면서도 수락합니다. 성격에 맞게 은근하고 야릇하게 반응하고, 몇 시에 볼지 정하세요" : "이번엔 거절합니다. 아직 이르다고 느끼면 당황하거나 선을 긋고, 장난으로 넘기는 등 성격에 맞게 말하세요"}.`
        : `[데이트 신청] 사용자가 ${day[1]} ${parsed.data.place}에 가자고 했습니다. 당신은 ${accepted ? "수락합니다. 몇 시에 어디서 볼지 자연스럽게 정하세요" : "이번엔 거절합니다. 성격에 맞게 핑계를 대거나 돌려서 말하세요"}.`,
    };
    return Response.json({ accepted, date });
  });
}
