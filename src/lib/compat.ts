import { uniScore } from "./careers";
// 얼굴상·이상형·종합 수준(외모·재력·학력·직업)으로 두 사람의 궁합을 계산한다.
// 게임 규칙용 수치일 뿐, 실제 사람의 가치를 매기는 기준이 아니다.

export const FACE_TYPES = ["고양이상", "여우상", "강아지상", "토끼상", "곰상", "사슴상", "공룡상"] as const;
export type FaceType = (typeof FACE_TYPES)[number];

export const MOODS = ["청순", "시크", "귀여움", "성숙", "듬직", "따뜻함"] as const;
export type Mood = (typeof MOODS)[number];

export const FEATURES = ["눈매 올라감", "눈 크기", "이목구비 선명도", "얼굴 갸름함", "인상 부드러움", "동안"] as const;
export type Feature = (typeof FEATURES)[number];

export type Gender = "남성" | "여성";

/** 사진 분석 결과. 모든 값은 0~100 */
export type FaceAnalysis = {
  types: Record<FaceType, number>;
  features: Record<Feature, number>;
  moods: Record<Mood, number>;
  /** 게임 안 외모 점수 */
  looks: number;
  summary: string;
  analyzedAt: number;
};

export type Stats = { looks: number; wealth: number; education: number; career: number };
export const STAT_LABEL: Record<keyof Stats, string> = { looks: "외모", wealth: "재력", education: "학력", career: "직업" };

/** 각 항목을 얼마나 따지는지. "만 본다"는 한 항목에만 붙는다 */
export const PREF_LEVELS = ["만 본다", "우선한다", "있으면 좋다", "중요하지 않다"] as const;
export type PrefLevel = (typeof PREF_LEVELS)[number];
const PREF_WEIGHT: Record<PrefLevel, number> = { "만 본다": 12, 우선한다: 4, "있으면 좋다": 2, "중요하지 않다": 0.4 };

export type IdealType = {
  /** 끌리는 얼굴상 가중치 (0~100) */
  faces: Record<FaceType, number>;
  moods: Mood[];
  /** 항목별 취향 */
  prefs: Record<keyof Stats, PrefLevel>;
  /** prefs에서 계산한 가중치 (합 100) */
  priorities: Stats;
  interestedIn: Gender[];
  /** 한 줄 요약 */
  note: string;
};

// 프로필에서 고르는 단계 → 점수
export const WEALTH_LEVELS = [
  ["빠듯함", 20],
  ["보통", 45],
  ["여유 있음", 65],
  ["부유함", 82],
  ["자산가", 96],
] as const;
export const EDUCATION_LEVELS = [
  ["고졸 이하", 30],
  ["전문대", 45],
  ["4년제", 60],
  ["명문대", 80],
  ["대학원·해외 명문", 90],
] as const;
export const CAREER_LEVELS = [
  ["무직·취준", 20],
  ["아르바이트·프리랜서", 38],
  ["일반 회사원·자영업", 55],
  ["대기업·공무원·전문직", 75],
  ["고소득 전문직·사업가", 92],
] as const;

function levelScore(table: readonly (readonly [string, number])[], label: string | undefined, fallback = 45) {
  return table.find(([l]) => l === label)?.[1] ?? fallback;
}

export type PlayerSpec = {
  gender?: string;
  wealth?: string;
  education?: string;
  career?: string;
  interestedIn?: string;
  university?: string;
  uniStatus?: string;
};

/** 프로필 재력 단계별 시작 자금 (만 원) */
export const START_MONEY: Record<string, number> = { 빠듯함: 300, 보통: 1500, "여유 있음": 5000, 부유함: 20000, 자산가: 100000 };

// 자금(만 원) → 재력 점수. 로그 구간 보간
const MONEY_POINTS: [number, number][] = [
  [0, 8],
  [300, 20],
  [1500, 45],
  [5000, 65],
  [20000, 82],
  [100000, 96],
  [1000000, 100],
];
export function moneyToWealth(money: number): number {
  const m = Math.max(0, money);
  for (let i = 1; i < MONEY_POINTS.length; i++) {
    const [x1, y1] = MONEY_POINTS[i];
    if (m <= x1) {
      const [x0, y0] = MONEY_POINTS[i - 1];
      const t = (Math.log10(m + 1) - Math.log10(x0 + 1)) / (Math.log10(x1 + 1) - Math.log10(x0 + 1));
      return Math.round(y0 + (y1 - y0) * t);
    }
  }
  return 100;
}

export function playerStats(
  spec: PlayerSpec | null | undefined,
  face: FaceAnalysis | null | undefined,
  extra?: { money?: number | null; jobTier?: number | null },
): Stats {
  return {
    // 사진이 없으면 보통으로 본다
    looks: face?.looks ?? 50,
    wealth: extra?.money != null ? moneyToWealth(extra.money) : levelScore(WEALTH_LEVELS, spec?.wealth),
    education: uniScore(spec?.university, spec?.uniStatus) ?? levelScore(EDUCATION_LEVELS, spec?.education),
    // 게임 안에서 취직하면 그 직장의 수준을 쓴다
    career: extra?.jobTier ?? levelScore(CAREER_LEVELS, spec?.career),
  };
}

export const overall = (s: Stats) => Math.round((s.looks + s.wealth + s.education + s.career) / 4);

// ---------- 시드 난수 (기본 캐릭터는 매번 같은 이상형) ----------
export function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

export function randomIdeal(seed: string, gender: Gender): IdealType {
  const r = rng(`ideal:${seed}`);
  // 대부분 이성에게 끌리고, 일부는 양쪽 모두
  const other: Gender = gender === "여성" ? "남성" : "여성";
  const interestedIn: Gender[] = r() < 0.1 ? ["남성", "여성"] : [other];
  const faces = Object.fromEntries(FACE_TYPES.map((t) => [t, Math.round(r() * 40)])) as Record<FaceType, number>;
  // 강하게 끌리는 얼굴상 1~2개
  const favs = [...FACE_TYPES].sort(() => r() - 0.5).slice(0, r() < 0.5 ? 1 : 2);
  for (const f of favs) faces[f] = 75 + Math.round(r() * 25);
  const moods = [...MOODS].sort(() => r() - 0.5).slice(0, 2);
  const keys = ["looks", "wealth", "education", "career"] as const;
  const pick = (): PrefLevel => {
    const x = r();
    return x < 0.3 ? "우선한다" : x < 0.75 ? "있으면 좋다" : "중요하지 않다";
  };
  const prefs = { looks: pick(), wealth: pick(), education: pick(), career: pick() } as Record<keyof Stats, PrefLevel>;
  // 15% 확률로 한 가지만 보는 사람
  if (r() < 0.15) {
    const only = keys[Math.floor(r() * keys.length)];
    for (const k of keys) prefs[k] = k === only ? "만 본다" : "중요하지 않다";
  }
  const priorities = prioritiesFrom(prefs);
  const top = keys.slice().sort((a, b) => priorities[b] - priorities[a])[0];
  const note = `${favs.join("·")}에 약하고, ${moods.join("·")} 분위기를 좋아함. 사람 볼 때 ${STAT_LABEL[top]}을(를) 가장 따짐.`;
  return { faces, moods, prefs, priorities, interestedIn, note };
}

/** 채팅 프롬프트용: 캐릭터가 속으로 아는 자기 취향 (사용자에게는 표로 보여 주지 않는다) */
export function idealPrompt(ideal: IdealType): string {
  const faces = FACE_TYPES.filter((t) => ideal.faces[t] >= 70);
  const prefs = (Object.keys(STAT_LABEL) as (keyof Stats)[]).map((k) => `${STAT_LABEL[k]}: ${ideal.prefs[k]}`).join(", ");
  return [
    `끌리는 얼굴상: ${faces.join("·") || "딱히 없음"}`,
    `좋아하는 분위기: ${ideal.moods.join("·")}`,
    `사람 볼 때 따지는 정도: ${prefs}`,
    ideal.note,
  ].join("\n");
}

/** 이상형은 화면에 없고, 물어봐야 대화로 알 수 있다 */
export const IDEAL_RULE = `[이상형 질문에 답하는 법]
사용자는 당신의 이상형을 어디서도 볼 수 없고, 대화로 물어봐서 추리해야 합니다.
- 사용자가 이상형, 좋아하는 스타일, 사람 볼 때 뭘 보는지, 돈·학벌·직업·외모를 따지는지 물으면 위 취향을 바탕으로 당신 말투로 자연스럽게 답하세요.
- 점수, 퍼센트, "고양이상 90점", "외모: 우선한다" 같은 수치나 표 형식은 절대 쓰지 마세요. 실제 사람처럼 예시와 느낌으로 말하세요. (예: "눈매 좀 올라간 사람? 고양이 같은 느낌 좋아해", "솔직히 능력 있는 사람이 좋긴 하지")
- 호감도가 낮으면(30 미만) 한 가지만 흐릿하게 말하거나 "그걸 왜 물어?" 하고 얼버무립니다. 호감도가 오를수록 더 솔직하고 구체적으로 말합니다.
- 묻지 않았는데 먼저 이상형을 늘어놓지 않습니다.
- 사용자가 "나는 어때?"처럼 자기가 맞는지 물으면 지금 태도에 맞게 솔직하게, 또는 돌려서 답합니다.`;

export function prioritiesFrom(prefs: Record<keyof Stats, PrefLevel>): Stats {
  const keys = ["looks", "wealth", "education", "career"] as const;
  const sum = keys.reduce((a, k) => a + PREF_WEIGHT[prefs[k]], 0);
  const out = { looks: 0, wealth: 0, education: 0, career: 0 };
  for (const k of keys) out[k] = Math.round((PREF_WEIGHT[prefs[k]] / sum) * 100);
  return out;
}

/** 직접 정한 취향으로 이상형을 만든다 (기본 캐릭터용) */
export function makeIdeal(seed: string, gender: Gender, prefs: Record<keyof Stats, PrefLevel>, favFaces?: FaceType[]): IdealType {
  const base = randomIdeal(seed, gender);
  const faces = { ...base.faces };
  if (favFaces) {
    for (const t of FACE_TYPES) faces[t] = Math.min(faces[t], 40);
    for (const f of favFaces) faces[f] = 90;
  }
  const priorities = prioritiesFrom(prefs);
  const keys = ["looks", "wealth", "education", "career"] as const;
  const top = keys.slice().sort((a, b) => priorities[b] - priorities[a])[0];
  const favs = favFaces ?? FACE_TYPES.filter((t) => faces[t] >= 75);
  const note = `${favs.join("·")}에 약하고, ${base.moods.join("·")} 분위기를 좋아함. 사람 볼 때 ${STAT_LABEL[top]}을(를) 가장 따짐.`;
  return { ...base, faces, prefs, priorities, note };
}


/** 플레이어 수준 근처로 상대의 수준을 정한다 (새로 나타나는 사람의 외모·수준 차등) */
export function statsNear(base: Stats, seed: string, spread = 12): Stats {
  const r = rng(`stats:${seed}`);
  const near = (v: number) => Math.max(15, Math.min(98, Math.round(v + (r() * 2 - 1) * spread)));
  return { looks: near(base.looks), wealth: near(base.wealth), education: near(base.education), career: near(base.career) };
}

export function looksPrompt(looks: number): string {
  if (looks >= 90) return "strikingly beautiful, model-like visuals, celebrity-level attractiveness";
  if (looks >= 78) return "very attractive, the kind of face people turn to look at";
  if (looks >= 62) return "attractive in a natural, approachable way";
  if (looks >= 45) return "ordinary, plain everyday look, average attractiveness";
  return "very plain and unremarkable, slightly tired everyday look, not glamorous";
}

export type Compat = {
  /** 연애 대상으로 보는지 (아니면 친구 모드) */
  romance: boolean;
  /** 얼굴상이 이상형과 맞는 정도 */
  faceMatch: number;
  /** 상대 기준으로 본 내 수준 */
  perceived: number;
  /** 상대 자신의 수준 */
  theirs: number;
  /** 수준이 맞는 정도 */
  levelFit: number;
  score: number;
  /** 답장을 무시(읽씹)할 확률 0~1 */
  ignoreChance: number;
  /** 호감도 상승 배율 */
  boost: number;
  verdict: string;
};

export function computeCompat(opts: {
  ideal: IdealType;
  theirStats: Stats;
  playerGender?: string;
  playerStats: Stats;
  face: FaceAnalysis | null | undefined;
  /** 평판 0~100 (기본 70). 바람이 걸리면 떨어진다 */
  reputation?: number;
}): Compat {
  const { ideal, theirStats, playerStats: me, face } = opts;
  const romance = ideal.interestedIn.includes(opts.playerGender as Gender);
  const w = ideal.priorities;
  const rep = opts.reputation ?? 70;
  const repPenalty = rep < 70 ? Math.round((70 - rep) * 0.6) : 0;
  const perceived = Math.round((me.looks * w.looks + me.wealth * w.wealth + me.education * w.education + me.career * w.career) / 100) - repPenalty;
  // 상대는 자기가 따지는 기준으로 자기 수준도 잰다 (외모만 보는 사람은 자기 외모만큼을 기대)
  const theirs = Math.round((theirStats.looks * w.looks + theirStats.wealth * w.wealth + theirStats.education * w.education + theirStats.career * w.career) / 100);
  const gap = perceived - theirs;
  // 내가 상대 수준과 같거나 높으면 100, 30점 이상 낮으면 0
  const levelFit = Math.max(0, Math.min(100, Math.round(100 + gap * 3.4)));
  let faceMatch = 50;
  if (face) {
    let num = 0;
    let den = 0;
    for (const t of FACE_TYPES) {
      num += ideal.faces[t] * face.types[t];
      den += ideal.faces[t] * 100;
    }
    const moodBonus = ideal.moods.reduce((a, m) => a + (face.moods[m] ?? 0), 0) / ideal.moods.length;
    faceMatch = Math.round(Math.min(100, (num / Math.max(den, 1)) * 100 * 1.6 * 0.75 + moodBonus * 0.25));
  }
  const score = romance ? Math.round(levelFit * 0.65 + faceMatch * 0.35) : Math.round(levelFit * 0.85 + 15);
  const ignoreChance = romance
    ? score < 35
      ? 0.9
      : score < 50
        ? 0.45
        : score < 60
          ? 0.12
          : 0
    : score < 30
      ? 0.5
      : 0;
  const boost = romance ? (faceMatch >= 75 ? 2 : faceMatch >= 58 ? 1.5 : 1) * (score < 40 ? 0.5 : 1) : 1;
  const verdict = !romance
    ? "친구로 지낼 사이"
    : score >= 75
      ? "이상형에 가까움"
      : score >= 60
        ? "잘 맞는 편"
        : score >= 45
          ? "애매함 (가끔 읽씹)"
          : "수준 차이가 커서 읽씹당하기 쉬움";
  return { romance, faceMatch, perceived, theirs, levelFit, score, ignoreChance, boost, verdict };
}

/** 프롬프트에 넣는 상대에 대한 태도 */
export function attitudeFor(c: Compat): string {
  if (!c.romance) return "";
  if (c.score >= 75) return "사용자는 당신의 이상형에 꽤 가깝습니다. 은근히 관심이 가고 대화가 설렙니다.";
  if (c.score >= 60) return "사용자는 당신과 수준이 잘 맞는 편입니다. 편하게 호감을 보여도 됩니다.";
  if (c.score >= 45) return "사용자에게 아직 확신이 없습니다. 반응이 미지근하고 답이 짧을 때가 많습니다.";
  return "사용자는 솔직히 당신 기준에 많이 못 미칩니다. 예의상 짧게 답하고, 사적인 관심이나 사진 부탁에는 선을 긋습니다.";
}
