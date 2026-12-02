// 매일 이벤트: 2026-12-01(한국 시간)부터 하루에 하나씩
export const EVENT_START = "2026-12-01";

export const ACTIVITIES = [
  { id: "outside", label: "외출하기", hint: "번화가나 동네를 걷다가 생기는 일" },
  { id: "home", label: "집에 있기", hint: "집에서 쉬다가 택배, 이웃, 배달, 잘못 온 연락 등으로 생기는 일" },
  { id: "community", label: "익명 커뮤니티 이용하기", hint: "익명 게시판, 댓글, 오픈채팅에서 생기는 일" },
  { id: "cafe", label: "카페에서 작업하기", hint: "단골 카페, 옆자리 손님, 직원과 생기는 일" },
  { id: "gym", label: "헬스장 가기", hint: "운동하다가 기구, 트레이너, 다른 회원과 생기는 일" },
  { id: "night-store", label: "편의점 야간 산책", hint: "밤늦게 편의점과 골목에서 생기는 일" },
  { id: "bookstore", label: "동네 서점 둘러보기", hint: "같은 책을 집거나 추천을 주고받으며 생기는 일" },
  { id: "rainy-bus", label: "비 오는 날 버스 타기", hint: "우산, 정류장, 버스 안에서 생기는 일" },
  { id: "meetup", label: "친구 모임 나가기", hint: "친구의 친구, 생일 파티, 술자리에서 생기는 일" },
  { id: "game", label: "게임 랜덤 매칭", hint: "온라인 게임에서 같은 팀이 되며 생기는 일" },
] as const;

export type ActivityId = (typeof ACTIVITIES)[number]["id"];

/** 한국 시간 기준 오늘 날짜 YYYY-MM-DD */
// "하루 끝내기"로 넘긴 날 수. 서버는 clock.ts가, 브라우저는 PlayerProvider가 채운다
const clock = globalThis as unknown as { __darakDayOffset?: number };
export function dayOffset() {
  return clock.__darakDayOffset ?? 0;
}
export function setDayOffset(n: number) {
  clock.__darakDayOffset = n;
}

/** 오늘 날짜(서울). 시각을 주지 않으면 넘긴 날 수까지 더한 게임 속 오늘 */
export function todayKST(now?: Date): string {
  const t = now ? now.getTime() : Date.now() + dayOffset() * 86_400_000;
  return new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
}

export function dayNumber(date: string): number {
  return Math.floor((Date.parse(date) - Date.parse(EVENT_START)) / 86_400_000) + 1;
}

/** 날짜마다 정해진 활동 3개 (모두에게 같은 선택지) */
export function activitiesFor(date: string) {
  let seed = 0;
  for (const ch of date) seed = (Math.imul(seed, 131) + ch.charCodeAt(0)) >>> 0;
  const pool = [...ACTIVITIES];
  const picked = [];
  for (let i = 0; i < 3; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    picked.push(pool.splice(seed % pool.length, 1)[0]);
  }
  return picked;
}

export function formatKoreanDate(date: string) {
  const [, m, d] = date.split("-").map(Number);
  return `${m}월 ${d}일`;
}

/** 서버 컴포넌트에서 쓰는 현재 시각 (connection() 뒤에서만 부른다) */
export function nowMs() {
  return Date.now();
}
