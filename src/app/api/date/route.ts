import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ADULT_DATE_PLACES, DATE_DAYS, DATE_PLACES } from "@/lib/gifts";
import { todayKST } from "@/lib/events";
import { loadClock } from "@/lib/clock";
import { getPlayerId, updatePlayer } from "@/lib/player";
import { compatFor, followsBack } from "@/lib/sim";
import { findCharacter } from "@/lib/store";
import { isDevotedTo } from "@/lib/devotion";

const schema = z.object({ characterId: z.string().min(1).max(64), days: z.number().int(), place: z.enum([...DATE_PLACES, ...ADULT_DATE_PLACES]) });
const isAdultPlace = (p: string) => (ADULT_DATE_PLACES as readonly string[]).includes(p);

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
  return updatePlayer(playerId, (s) => {
    const motel = isAdultPlace(parsed.data.place);
    // 모텔은 계정에 19세 이상 확인을 켠 경우만
    if (motel && !s.adultOk) return Response.json({ error: "19세 이상 확인을 켠 계정만 고를 수 있어요." }, { status: 403 });
    const aff = s.affinity[c.id] ?? 0;
    const cp = compatFor(c, s);
    const partner = s.partners.includes(c.id);
    // 만든 사람이 "이 사용자에게 순종·헌신"으로 설정한 캐릭터는 데이트를 거절하지 않는다 (모텔은 성인 캐릭터만)
    const devoted = isDevotedTo(c, s, playerId) && (!motel || !!c.isAdult);
    // 모텔: 연인이면서 호감도가 높을수록 잘 받아 준다(최대 90%). 연인이 아니면 85 이상 50%, 70 이상 20%, 그 밑은 거의 거절
    const chance = devoted
      ? 1
      : motel
      ? partner
        ? Math.min(0.9, Math.max(0.1, (aff - 40) / 60) * 0.9 + 0.05)
        : aff >= 85
          ? 0.5
          : aff >= 70
            ? 0.2
            : 0.02
      : partner
        ? 0.95
        : aff >= 50
          ? 0.85
          : aff >= 30
            ? 0.35 + cp.score / 250
            : followsBack(c, s)
              ? 0.3
              : 0.08;
    const accepted = Math.random() < chance;
    if (accepted) (s.dates ??= []).push({ id: randomUUID().slice(0, 8), charId: c.id, name: c.name, date, place: parsed.data.place, status: "accepted" });
    (s.actions ??= {})[c.id] = {
      kind: "date",
      at: Date.now(),
      text: motel
        ? `[데이트 신청] 사용자가 ${day[1]} 모텔에 가자고 했습니다. 당신은 ${accepted ? "수락합니다. 부끄러워하거나 장난스럽게, 성격대로 받아 주세요 (노골적 묘사 없이)" : partner ? "이번엔 거절합니다. 성격대로 돌려 말하세요" : "거절합니다. 아직 그런 사이가 아니라고 선을 긋습니다 (당황·불쾌함은 성격대로)"}.`
        : `[데이트 신청] 사용자가 ${day[1]} ${parsed.data.place}에 가자고 했습니다. 당신은 ${accepted ? "수락합니다. 몇 시에 어디서 볼지 자연스럽게 정하세요" : "이번엔 거절합니다. 성격에 맞게 핑계를 대거나 돌려서 말하세요"}.`,
    };
    return Response.json({ accepted, date });
  });
}
