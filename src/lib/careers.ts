// 고를 수 있는 직업·직급(월급, 만 원)과 대학. 화면과 서버가 같이 쓴다.

export type JobOption = { id: string; name: string; tier: number; ranks: readonly (readonly [string, number])[] };

export const JOBS: readonly JobOption[] = [
  { id: "none", name: "무직·취준", tier: 18, ranks: [["-", 0]] },
  { id: "student", name: "대학생", tier: 35, ranks: [["재학", 0], ["알바 병행", 90]] },
  { id: "parttime", name: "아르바이트", tier: 28, ranks: [["파트타임", 110], ["풀타임", 200]] },
  { id: "sme", name: "중소기업", tier: 45, ranks: [["사원", 270], ["대리", 320], ["과장", 390], ["차장", 450], ["부장", 520]] },
  { id: "midsize", name: "중견기업", tier: 55, ranks: [["사원", 320], ["대리", 380], ["과장", 460], ["차장", 540], ["부장", 620]] },
  { id: "large", name: "대기업", tier: 70, ranks: [["사원", 430], ["대리", 520], ["과장", 640], ["차장", 760], ["부장", 900], ["임원", 1500]] },
  { id: "foreign", name: "외국계 기업", tier: 74, ranks: [["Associate", 480], ["Manager", 700], ["Director", 1100]] },
  { id: "civil", name: "공무원", tier: 62, ranks: [["9급", 230], ["7급", 280], ["6급", 350], ["5급", 430], ["4급", 550]] },
  { id: "teacher", name: "교사", tier: 62, ranks: [["신규", 260], ["5년 차", 330], ["10년 차", 400], ["교감", 600]] },
  { id: "nurse", name: "간호사", tier: 60, ranks: [["신규", 330], ["책임", 450], ["수간호사", 560]] },
  { id: "dev", name: "IT 개발자", tier: 68, ranks: [["주니어", 380], ["미들", 550], ["시니어", 750], ["리드", 950]] },
  { id: "designer", name: "디자이너", tier: 55, ranks: [["주니어", 280], ["시니어", 420], ["실장", 550]] },
  { id: "finance", name: "금융권", tier: 76, ranks: [["행원", 450], ["대리", 580], ["차장", 800], ["지점장", 1100]] },
  { id: "doctor", name: "의사", tier: 92, ranks: [["인턴", 350], ["레지던트", 420], ["전문의", 1300], ["개원의", 2500]] },
  { id: "lawyer", name: "변호사", tier: 90, ranks: [["어쏘", 800], ["시니어", 1200], ["파트너", 3000]] },
  { id: "creator", name: "크리에이터", tier: 50, ranks: [["초보", 80], ["중견", 400], ["대형", 2000]] },
  { id: "owner", name: "자영업", tier: 52, ranks: [["소규모", 350], ["중규모", 700], ["다점포", 1500]] },
  { id: "ceo", name: "사업가", tier: 85, ranks: [["스타트업 대표", 600], ["중견기업 대표", 2500]] },
];

export const UNIVERSITIES = [
  ["고졸", 30],
  ["전문대", 45],
  ["지방 사립대", 52],
  ["지방 국립대", 60],
  ["수도권 대학", 62],
  ["서울 중위권 대학", 68],
  ["서울 상위권 대학", 80],
  ["최상위 명문대", 92],
  ["의대·치대·한의대", 95],
  ["해외 명문대", 93],
] as const;

export const UNI_STATUS = ["재학", "휴학", "졸업", "대학원"] as const;

export function jobOf(id?: string) {
  return JOBS.find((j) => j.id === id);
}

/** 직업과 직급 → 게임 속 직장 정보 (직급이 높을수록 수준도 조금 오른다) */
export function jobFrom(id?: string, rank?: string) {
  const j = jobOf(id);
  if (!j) return null;
  const i = Math.max(0, j.ranks.findIndex(([r]) => r === rank));
  const [title, salary] = j.ranks[i];
  return { company: j.name, title: title === "-" ? "" : title, tier: Math.min(98, j.tier + i * 4), salary };
}

/** 대학과 재학 상태 → 학력 점수 */
export function uniScore(name?: string, status?: string) {
  const u = UNIVERSITIES.find(([n]) => n === name);
  if (!u) return null;
  return Math.min(98, u[1] + (status === "대학원" ? 5 : 0));
}
