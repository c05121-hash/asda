import "server-only";
import type { Character } from "./characters";
import { statsNear } from "./compat";
import { todayKST } from "./events";
import { loadPlayer, updatePlayer, type DayRecord, type PlayerState } from "./player";
import { myStats } from "./sim";

// 이벤트에서 만난 새 인물(히로인)을 만들고 그 이벤트에 잇는다.
// 이벤트는 '요청한 시각의 오늘'이 아니라 이벤트가 열린 날짜(eventDate)로 찾는다.
// 공용 날짜는 누가 '하루 끝내기'를 누르면 바뀌기 때문에, 만들기 도중 날짜가 넘어가도 원래 이벤트에 붙어야 한다.

/** 히로인을 붙일 수 있는 이벤트는 최근 3일 안의 것만 (오래된 이벤트를 나중에 이어 붙이지 않게) */
const MAX_AGE_DAYS = 3;

function recentEnough(date: string) {
  const age = (Date.parse(todayKST()) - Date.parse(date)) / 86_400_000;
  return age >= 0 && age <= MAX_AGE_DAYS;
}

export type HeroineCheck = { ok: true; day: DayRecord; heroineId?: string } | { ok: false; error: string; status: number };

/** 이 날짜의 이벤트에 새 히로인을 붙일 수 있는지 (heroineId가 있으면 이미 만든 것) */
export function checkHeroineSlot(s: PlayerState, date: string): HeroineCheck {
  const day = s.days[date];
  if (!day) return { ok: false, error: "이 이벤트 기록을 찾을 수 없어요. 오늘 이벤트를 다시 확인해 주세요.", status: 404 };
  if (day.encounter.characterId) return { ok: false, error: "이 이벤트는 이미 아는 사람과의 만남이에요.", status: 409 };
  if (day.chosen === undefined || !day.result) return { ok: false, error: "이벤트에서 먼저 선택해 주세요.", status: 409 };
  if (day.result === "bad") return { ok: false, error: "이번 만남은 잘 풀리지 않아서 새 인연을 만들 수 없어요.", status: 409 };
  if (day.heroineId) return { ok: true, day, heroineId: day.heroineId };
  if (!recentEnough(date)) return { ok: false, error: "너무 오래된 이벤트라 새 인연을 이어 붙일 수 없어요.", status: 409 };
  return { ok: true, day };
}

export async function precheckHeroine(playerId: string, date: string): Promise<HeroineCheck> {
  return checkHeroineSlot(await loadPlayer(playerId), date);
}

// 같은 이벤트로 두 번 만들기를 동시에 누르면 하나만 통과
const inFlight = ((globalThis as unknown as { __darakHeroineInFlight?: Set<string> }).__darakHeroineInFlight ??= new Set());
export function claimHeroine(playerId: string, date: string): (() => void) | null {
  const key = `${playerId}:${date}`;
  if (inFlight.has(key)) return null;
  inFlight.add(key);
  return () => inFlight.delete(key);
}

/** 캐릭터를 이벤트에 잇는다. 이미 같은 캐릭터가 붙어 있으면 그대로 성공 (다시 시도해도 중복되지 않게) */
export async function linkHeroine(playerId: string, c: Character, date: string) {
  return updatePlayer(playerId, (s) => {
    const chk = checkHeroineSlot(s, date);
    if (!chk.ok) return { ok: false as const, error: chk.error, status: chk.status };
    if (chk.heroineId) return chk.heroineId === c.id ? { ok: true as const, status: s.follows[c.id]?.status ?? "met", stats: null } : { ok: false as const, error: "이 이벤트에는 이미 다른 인연이 있어요.", status: 409 };
    const day = chk.day;
    day.heroineId = c.id;
    // 이벤트로 만나는 사람은 내 수준 근처 (외모·재력·학력·직업 차등)
    const stats = statsNear(myStats(s), c.id, 10);
    const pick = day.encounter.choices[day.chosen!];
    const base = day.outcomeText ?? day.encounter.outcomes[day.result!];
    s.memories[c.id] = `${day.encounter.title}: ${day.encounter.scene} 플레이어의 선택: "${pick.text}". 결과: ${base}`;
    // good이면 바로 맞팔, neutral이면 서로 알게 된 상태
    const status = day.result === "good" ? "mutual" : "met";
    s.follows[c.id] = { status, since: Date.now() };
    s.affinity[c.id] = day.result === "good" ? 25 : 10;
    return { ok: true as const, status, stats };
  });
}
