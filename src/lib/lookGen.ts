// 외형 자동 생성 알고리즘. 값들을 서로 독립적으로 뽑지 않고, 정해진 순서대로 앞의 결정에 맞춰 뽑는다.
//   체형·골격 → 키·몸무게(BMI 범위) → 어깨·가슴·허리·엉덩이·비율 → 모순 검사·보정 → 시각 묘사
// 직업·취미는 확률만 바꾼다 (트레이너라도 항상 운동형은 아니다).
// 순수 함수만 있으므로 서버·클라이언트 어디서나 쓸 수 있다. 시드가 같으면 결과도 같다.

import { FACE_TYPES, rng, type FaceType } from "./compat";
import {
  ART_STYLES,
  BODY_TYPES,
  CUP_DIFF,
  FASHION_STYLES,
  type ArtStyle,
  type Body,
  type BodyType,
  type Cup,
  type Exposure,
  type Face,
  type FaceSize,
  type FashionProfile,
  type FashionStyle,
  type Freq,
  type FrameType,
  type Hair,
  type Look,
  type LookBasics,
  type LookPart,
  type PhotographyProfile,
  type ProfilePicType,
  type WardrobeItem,
  BODY_LIMITS,
  BODY_LIMIT_LABEL,
  clampBodyLimits,
} from "./lookTypes";
import { CATALOG, COLOR_KO, type ItemTemplate } from "./wardrobeCatalog";

type R = () => number;

/* ───────── 작은 도구 ───────── */

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
function normal(r: R, mean: number, sd: number) {
  const u = Math.max(1e-9, r());
  const v = r();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function pickW<T>(r: R, entries: [T, number][]): T {
  const total = entries.reduce((a, [, w]) => a + Math.max(0, w), 0);
  if (total <= 0) return entries[0][0];
  let x = r() * total;
  for (const [v, w] of entries) {
    x -= Math.max(0, w);
    if (x <= 0) return v;
  }
  return entries[entries.length - 1][0];
}
const pick = <T,>(r: R, list: readonly T[]) => list[Math.floor(r() * list.length) % list.length];
function pickN<T>(r: R, list: readonly T[], n: number): T[] {
  const pool = [...list];
  const out: T[] = [];
  while (pool.length && out.length < n) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
  return out;
}

/* ───────── 직업·취미·성격에서 읽는 신호 ───────── */

export type Signals = Record<
  | "strength"
  | "endurance"
  | "sport"
  | "gymJob"
  | "sedentary"
  | "foodie"
  | "fashion"
  | "diet"
  | "outdoor"
  | "office"
  | "student"
  | "creative"
  | "gamer"
  | "music"
  | "pets"
  | "books"
  | "cafeJob"
  | "shy"
  | "outgoing"
  | "calm"
  | "tidy"
  | "messy",
  number
>;

export function signalsOf(b: LookBasics): Signals {
  // 해외축구·축구 보기는 운동이 아니라 시청
  const all = [b.job, (b.hobbies ?? []).join(" "), b.description, b.personality]
    .filter(Boolean)
    .join(" ")
    .replace(/해외\s?축구|축구\s?(보기|시청|직관)/g, "축구시청");
  const job = b.job ?? "";
  const per = b.personality ?? "";
  const has = (re: RegExp, s = all) => (re.test(s) ? 1 : 0);
  return {
    strength: has(/헬스|3대|웨이트|보디빌딩|크로스핏|벌크|데드|스쿼트|벤치/),
    endurance: has(/러닝|마라톤|수영|자전거|사이클|등산|트레킹/),
    sport: has(/농구|축구(?!시청)|풋살|배구|테니스|클라이밍|필라테스|요가|발레|댄스|복싱|주짓수|체대|체육/),
    gymJob: has(/트레이너|코치|헬스장|PT|필라테스 강사|요가 강사/, job),
    sedentary: has(/게임|PC방|롤|사무|편집|개발|디자이너|웹툰|그림|야근|작가|프로그래머|축구시청|코딩|원고/),
    foodie: has(/맛집|디저트|국밥|먹방|요리|술|빵|베이킹|간식|편의점/),
    fashion: has(/패션|옷|코디|쇼핑|스타일링|모델|ootd|OOTD|구제|룩북|빈티지 옷/),
    diet: has(/닭가슴살|식단|다이어트|도시락|단백질/),
    outdoor: has(/러닝|등산|캠핑|여행|산책|자전거|서핑|낚시|마라톤/),
    office: has(/회사|사원|영업|마케터|개발자|기획|회계|은행|공무원|편집자|출판|대리|과장|팀장|직장/, job),
    student: has(/학년|대학생|새내기|휴학|대학원|학생/, job),
    creative: has(/그림|웹툰|디자인|미대|작가|음악|밴드|보컬|사진|일러스트/),
    gamer: has(/게임|PC방|롤|배그|오버워치|발로란트|스팀|듀오/),
    music: has(/기타|밴드|보컬|LP|음악|노래|피아노|공연/),
    pets: has(/고양이|강아지|반려/),
    books: has(/책|서점|필사|편집|독서|문학/),
    cafeJob: has(/카페|바리스타/, job),
    shy: has(/쑥스|수줍|부끄|내성|말수가 적|조용|쉽게 들이지|낯가/, per),
    outgoing: has(/밝|수다|활발|장난|에너지|털털|능청|들뜬/, per),
    calm: has(/차분|건조|단정|여유|조용/, per),
    tidy: has(/꼼꼼|단정|깔끔|정확|맞춤법/, per),
    messy: has(/털털|덜렁|정신없|쉬는 법을 모른|입이 험/, per),
  };
}

export type JobKind = "student" | "cafe" | "gym" | "office" | "creative" | "freelance";
export function jobKindOf(b: Pick<LookBasics, "job">): JobKind {
  const j = b.job ?? "";
  if (/학년|대학생|새내기|휴학|대학원|학생/.test(j)) return "student";
  if (/카페|바리스타/.test(j)) return "cafe";
  if (/트레이너|코치|헬스|PT|필라테스|요가/.test(j)) return "gym";
  if (/회사|사원|영업|마케터|개발자|기획|회계|은행|공무원|편집자|출판|대리|과장|팀장|직장/.test(j)) return "office";
  if (/작가|디자이너|일러스트|웹툰|음악|밴드|사진/.test(j)) return "creative";
  return "freelance";
}

const athleticOf = (s: Signals) => clamp(s.strength * 0.6 + s.endurance * 0.5 + s.sport * 0.4 + s.gymJob * 0.6, 0, 1);

/* ───────── 신체 ───────── */

export type GKey = "F" | "M";
export const gk = (b: Pick<LookBasics, "gender">): GKey => (b.gender === "남성" ? "M" : "F");

export const BMI_RANGE: Record<BodyType, Record<GKey, [number, number]>> = {
  마른: { F: [16.8, 18.3], M: [17.5, 19.3] },
  슬림: { F: [18.0, 19.9], M: [19.0, 21.2] },
  평균: { F: [19.5, 22.0], M: [21.0, 23.8] },
  탄탄: { F: [19.5, 22.3], M: [21.5, 24.0] },
  운동형: { F: [20.0, 23.0], M: [22.5, 25.2] },
  근육질: { F: [21.5, 24.5], M: [24.0, 28.0] },
  볼륨감: { F: [20.5, 23.5], M: [22.0, 25.0] },
  통통: { F: [23.0, 27.0], M: [25.0, 29.5] },
  "어깨 넓은": { F: [19.5, 22.5], M: [21.5, 24.5] },
  "하체 발달": { F: [20.0, 23.2], M: [21.5, 24.5] },
  "상체 발달": { F: [20.0, 23.0], M: [22.5, 25.8] },
  복합: { F: [19.0, 23.0], M: [21.0, 25.0] },
};
export const MUSCLE_RANGE: Record<BodyType, [number, number]> = {
  마른: [8, 25],
  슬림: [15, 32],
  평균: [20, 40],
  탄탄: [40, 62],
  운동형: [55, 75],
  근육질: [72, 92],
  볼륨감: [22, 42],
  통통: [15, 35],
  "어깨 넓은": [35, 60],
  "하체 발달": [35, 60],
  "상체 발달": [50, 78],
  복합: [28, 55],
};
// 체형별 둘레 보정 (cm)
export const SHAPE_ADJ: Partial<Record<BodyType, Partial<Record<"shoulder" | "chest" | "waist" | "hip" | "thigh" | "calf", number>>>> = {
  볼륨감: { chest: 5, hip: 4, waist: -1, thigh: 1 },
  "하체 발달": { hip: 4, thigh: 4, calf: 2, shoulder: -0.5 },
  "상체 발달": { shoulder: 2, chest: 4, waist: 1 },
  "어깨 넓은": { shoulder: 2.5, chest: 1.5 },
  운동형: { waist: -2, chest: 2, shoulder: 1, thigh: 2, calf: 1 },
  근육질: { waist: -1, chest: 5, shoulder: 2.5, thigh: 4, calf: 2 },
  탄탄: { waist: -1.5, thigh: 1, calf: 1 },
  통통: { waist: 3, thigh: 1, chest: 1 },
  마른: { thigh: -1, calf: -1 },
};

export const BODY_TYPE_EN: Record<BodyType, string> = {
  마른: "thin, lean",
  슬림: "slim",
  평균: "average",
  탄탄: "toned, firm",
  운동형: "athletic",
  근육질: "muscular, gym-trained",
  볼륨감: "curvy, soft volume at chest and hips",
  통통: "chubby, soft and rounded",
  "어깨 넓은": "broad-shouldered",
  "하체 발달": "lower-body-heavy (strong thighs and hips)",
  "상체 발달": "upper-body-developed (broad chest and arms)",
  복합: "mixed, average with some athletic definition",
};

function chooseBodyType(r: R, b: LookBasics, s: Signals): BodyType {
  const F = gk(b) === "F";
  const a = athleticOf(s);
  const w: Record<BodyType, number> = F
    ? { 마른: 8, 슬림: 22, 평균: 28, 탄탄: 8, 운동형: 4, 근육질: 1, 볼륨감: 8, 통통: 9, "어깨 넓은": 3, "하체 발달": 7, "상체 발달": 1, 복합: 1 }
    : { 마른: 8, 슬림: 16, 평균: 28, 탄탄: 12, 운동형: 8, 근육질: 4, 볼륨감: 0, 통통: 12, "어깨 넓은": 6, "하체 발달": 2, "상체 발달": 3, 복합: 1 };
  w.탄탄 *= 1 + 3 * a;
  w.운동형 *= 1 + 6 * a;
  w.근육질 *= 1 + (F ? 3 : 8) * (s.strength + s.gymJob * 0.5);
  w["상체 발달"] *= 1 + (F ? 1 : 4) * s.strength;
  w["하체 발달"] *= 1 + 2 * s.endurance + s.sport;
  w.통통 *= (1 - 0.85 * a) * (1 + 1.2 * s.sedentary + 1.5 * s.foodie) * (1 - 0.5 * s.diet);
  w.마른 *= (1 - 0.6 * a) * (1 + 0.5 * s.fashion);
  w.슬림 *= 1 + 0.8 * s.fashion + 0.4 * s.diet;
  w.평균 *= 1 + 0.3 * s.sedentary;
  w.볼륨감 *= 1 + 0.3 * s.foodie;
  if (b.age >= 30) {
    w.평균 *= 1.2;
    w.마른 *= 0.7;
  }
  return pickW(r, BODY_TYPES.map((t) => [t, w[t]]));
}

function chooseFrame(r: R, b: LookBasics, t: BodyType): FrameType {
  const F = gk(b) === "F";
  const w: Record<FrameType, number> = F ? { small: 35, medium: 55, large: 10 } : { small: 15, medium: 60, large: 25 };
  if (t === "근육질" || t === "상체 발달" || t === "어깨 넓은") {
    w.large *= 2.5;
    w.small *= 0.3;
  }
  if (t === "마른" || t === "슬림") w.small *= 1.6;
  return pickW(r, Object.entries(w) as [FrameType, number][]);
}

/** 체형·골격 → 키·몸무게 → 둘레·비율 순서로 신체를 만든다 */
export function generateBody(b: LookBasics, seed: string, overrides: Partial<Body> = {}): { body: Body; fixes: string[] } {
  const r = rng(`body:${seed}`);
  const s = signalsOf(b);
  const g = gk(b);
  const F = g === "F";
  const bodyType = overrides.bodyType ?? chooseBodyType(r, b, s);
  const frameType = overrides.frameType ?? chooseFrame(r, b, bodyType);
  const frameN = { small: -1, medium: 0, large: 1 }[frameType];

  let h = overrides.heightCm ?? normal(r, F ? 162.3 : 174.2, F ? 5 : 5.5) + frameN * (F ? 2.5 : 3) - (b.age >= 30 ? 0.8 : 0);
  h = Math.round(clamp(h, F ? 148 : 158, F ? 182 : 194));
  const [lo, hi] = BMI_RANGE[bodyType][g];
  const bmi = overrides.weightKg ? overrides.weightKg / (h / 100) ** 2 : lo + ((r() + r()) / 2) * (hi - lo);
  const weight = overrides.weightKg ?? Math.round(bmi * (h / 100) ** 2 * 2) / 2;
  const [mLo, mHi] = MUSCLE_RANGE[bodyType];
  const muscle = overrides.muscleLevel ?? Math.round(mLo + r() * (mHi - mLo) + athleticOf(s) * 5);

  const dB = bmi - (F ? 20 : 22);
  const adj = SHAPE_ADJ[bodyType] ?? {};
  const n = () => normal(r, 0, 0.6);
  const body: Body = {
    heightCm: h,
    weightKg: weight,
    bodyType,
    frameType,
    shoulderWidthCm: (F ? 0.226 : 0.236) * h + frameN * (F ? 1.2 : 1.5) + (muscle - 40) * 0.02 + (adj.shoulder ?? 0) + n(),
    chestCm: (F ? 0.505 : 0.535) * h + dB * (F ? 2.2 : 2.4) + frameN * 1.5 + (F ? 0 : (muscle - 40) * 0.08) + (adj.chest ?? 0) + n(),
    waistCm: (F ? 0.405 : 0.44) * h + dB * (F ? 2.6 : 2.8) - (muscle - 40) * 0.04 + (adj.waist ?? 0) + n(),
    hipCm: (F ? 0.553 : 0.535) * h + dB * (F ? 2.2 : 2.0) + frameN * 1.0 + (adj.hip ?? 0) + n(),
    armLengthCm: (F ? 0.437 : 0.445) * h + n(),
    legRatio: normal(r, F ? 0.47 : 0.475, 0.008),
    upperLowerRatio: 0,
    headToBody: h / normal(r, F ? 22.0 : 23.3, 0.5),
    neckLength: pickW(r, [
      ["short", bodyType === "근육질" || bodyType === "상체 발달" ? 50 : 20],
      ["average", 55],
      ["long", (F ? 30 : 15) + (bodyType === "마른" || bodyType === "슬림" ? 15 : 0)],
    ]),
    muscleLevel: muscle,
    fatDistribution: pickW(
      r,
      F
        ? [
            ["even", 50],
            ["lower", bodyType === "하체 발달" ? 120 : 35],
            ["belly", bodyType === "통통" ? 30 : 10],
            ["upper", bodyType === "볼륨감" ? 40 : 5],
          ]
        : [
            ["even", 45],
            ["belly", bodyType === "통통" ? 120 : 35],
            ["upper", 15],
            ["lower", 5],
          ],
    ),
    thighCm: (F ? 0.305 : 0.31) * h + dB * 1.8 + (muscle - 40) * 0.04 + (adj.thigh ?? 0) + n(),
    calfCm: (F ? 0.2 : 0.21) * h + dB * 0.9 + (muscle - 40) * 0.02 + (adj.calf ?? 0) + n(),
    handSize: "medium",
    silhouette: "I",
    description: "",
    ...stripUndef(overrides),
  };
  const handScore = (h - (F ? 162 : 174)) / 6 + frameN * 0.7 + (r() - 0.5);
  if (!overrides.handSize) body.handSize = handScore < -0.8 ? "small" : handScore > 0.9 ? "large" : "medium";
  return validateBody(body, b);
}

function stripUndef<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "")) as Partial<T>;
}

/** 수치 사이의 모순을 고치고 묘사를 다시 만든다. 고친 내용을 한국어로 돌려준다. */
export function validateBody(input: Body, b: Pick<LookBasics, "gender" | "age">): { body: Body; fixes: string[] } {
  const F = gk(b) === "F";
  const g = gk(b);
  const fixes: string[] = [];
  const x: Body = { ...input };
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);

  x.heightCm = Math.round(clamp(num(x.heightCm, F ? 162 : 174), F ? 145 : 155, F ? 185 : 200));
  if (!BODY_TYPES.includes(x.bodyType)) x.bodyType = "평균";
  const [lo, hi] = BMI_RANGE[x.bodyType][g];
  const m2 = (x.heightCm / 100) ** 2;
  x.weightKg = num(x.weightKg, ((lo + hi) / 2) * m2);
  const bmi = x.weightKg / m2;
  if (bmi < lo - 0.6 || bmi > hi + 0.6) {
    const target = clamp(bmi, lo, hi);
    x.weightKg = Math.round(target * m2 * 2) / 2;
    fixes.push(`BMI ${r1(bmi)}가 '${x.bodyType}' 체형 범위(${lo}~${hi})를 벗어나 몸무게를 ${x.weightKg}kg으로 맞췄어요.`);
  }
  const h = x.heightCm;
  x.shoulderWidthCm = num(x.shoulderWidthCm, (F ? 0.226 : 0.236) * h);
  const sLo = (F ? 0.205 : 0.215) * h;
  const sHi = (F ? 0.255 : 0.27) * h;
  if (x.shoulderWidthCm < sLo || x.shoulderWidthCm > sHi) {
    x.shoulderWidthCm = clamp(x.shoulderWidthCm, sLo, sHi);
    fixes.push("어깨 너비를 키에 맞는 범위로 고쳤어요.");
  }
  // 여성은 속옷 사이즈(밑가슴 + 컵)를 정했으면 그 값으로 가슴둘레를 정한다
  if (F && x.underbustCm && x.cup && CUP_DIFF[x.cup] != null) x.chestCm = x.underbustCm + CUP_DIFF[x.cup];
  x.chestCm = clamp(num(x.chestCm, 0.5 * h), 0.42 * h, 0.72 * h);
  x.hipCm = clamp(num(x.hipCm, 0.55 * h), 0.47 * h, 0.72 * h);
  x.waistCm = clamp(num(x.waistCm, 0.42 * h), 0.33 * h, 0.66 * h);
  const hipGap = F ? 12 : 4;
  if (x.waistCm > x.hipCm - hipGap) {
    x.waistCm = x.hipCm - hipGap;
    fixes.push("허리가 엉덩이보다 굵지 않게 허리 둘레를 줄였어요.");
  }
  const chestGap = F ? 6 : x.bodyType === "통통" ? 0 : 4;
  if (x.waistCm > x.chestCm - chestGap) {
    x.waistCm = x.chestCm - chestGap;
    fixes.push("허리가 가슴둘레보다 굵지 않게 고쳤어요.");
  }
  x.thighCm = num(x.thighCm, 0.3 * h);
  if (x.thighCm > x.hipCm * 0.64) {
    x.thighCm = x.hipCm * 0.64;
    fixes.push("허벅지 둘레를 엉덩이 둘레에 맞게 줄였어요.");
  }
  x.calfCm = num(x.calfCm, 0.2 * h);
  if (x.calfCm > x.thighCm * 0.78) {
    x.calfCm = x.thighCm * 0.78;
    fixes.push("종아리가 허벅지보다 지나치게 굵지 않게 고쳤어요.");
  }
  if (x.calfCm < x.thighCm * 0.55) x.calfCm = x.thighCm * 0.55;
  x.armLengthCm = clamp(num(x.armLengthCm, 0.44 * h), 0.4 * h, 0.48 * h);
  const lr = num(x.legRatio, 0.47);
  if (lr < 0.44 || lr > 0.5) fixes.push("다리 비율을 현실적인 범위(0.44~0.50)로 고쳤어요.");
  x.legRatio = r2(clamp(lr, 0.44, 0.5));
  x.upperLowerRatio = r2((1 - x.legRatio) / x.legRatio);
  const hb = num(x.headToBody, 7.2);
  if (hb < 6.5 || hb > 8) fixes.push("등신 비율을 현실적인 범위(6.5~8.0)로 고쳤어요.");
  x.headToBody = r1(clamp(hb, 6.5, 8));
  const [mLo, mHi] = MUSCLE_RANGE[x.bodyType];
  const ml = Math.round(num(x.muscleLevel, (mLo + mHi) / 2));
  x.muscleLevel = clamp(ml, Math.max(0, mLo - 12), Math.min(100, mHi + 12));
  if (x.muscleLevel !== ml) fixes.push(`근육량을 '${x.bodyType}' 체형에 맞게 ${x.muscleLevel}로 고쳤어요.`);

  for (const k of ["shoulderWidthCm", "chestCm", "waistCm", "hipCm", "armLengthCm", "thighCm", "calfCm"] as const) x[k] = r1(x[k]);
  x.silhouette = silhouetteOf(x, F);
  x.description = describeBody(x, b);
  // 마지막으로 허용 범위(BODY_LIMITS) 안으로: 자동 생성·보정 결과가 서버 검증에 걸리지 않게
  const clamped = clampBodyLimits(x);
  for (const k of Object.keys(BODY_LIMITS) as (keyof typeof BODY_LIMITS)[]) {
    if (clamped[k] !== x[k] && typeof x[k] === "number") fixes.push(`${BODY_LIMIT_LABEL[k]} ${x[k]}이(가) 허용 범위(${BODY_LIMITS[k][0]}~${BODY_LIMITS[k][1]})를 벗어나 ${clamped[k]}(으)로 맞췄어요.`);
  }
  return { body: clamped, fixes };
}

function silhouetteOf(x: Body, F: boolean): Body["silhouette"] {
  const whr = x.waistCm / x.hipCm;
  const sh = x.shoulderWidthCm / x.heightCm;
  if (F) {
    if (whr > 0.82) return "O";
    if (x.hipCm > x.chestCm + 7) return "A";
    if (sh > 0.236) return "V";
    if (whr < 0.74) return "X";
    return x.bodyType === "마른" || x.bodyType === "슬림" ? "I" : "H";
  }
  if (x.waistCm > x.chestCm - 6) return "O";
  if (sh > 0.245 && whr < 0.9) return "V";
  return x.bodyType === "마른" || x.bodyType === "슬림" ? "I" : "H";
}

function ageWord(age: number) {
  if (age <= 21) return "early-twenties";
  if (age <= 24) return "early-twenties";
  if (age <= 29) return "late-twenties";
  if (age <= 34) return "early-thirties";
  if (age <= 39) return "late-thirties";
  return `${Math.floor(age / 10) * 10}s`;
}

export function describeBody(x: Body, b: Pick<LookBasics, "gender" | "age">): string {
  const F = gk(b) === "F";
  const bmi = x.weightKg / (x.heightCm / 100) ** 2;
  const sh = x.shoulderWidthCm / x.heightCm;
  const shoulders = sh < (F ? 0.218 : 0.228) ? "narrow" : sh < (F ? 0.232 : 0.243) ? "average-width" : "broad";
  const whr = x.waistCm / x.hipCm;
  const waist = F ? (whr < 0.72 ? "a clearly defined waist" : whr < 0.78 ? "a softly defined waist" : "a fairly straight waistline") : whr < 0.86 ? "a trim waist" : whr < 0.93 ? "an average waist" : "a thicker midsection";
  const hipR = x.hipCm / x.heightCm;
  const hips = F ? (hipR > 0.575 ? "fuller hips" : hipR < 0.535 ? "narrow hips" : "moderate hips") : hipR > 0.56 ? "solid hips" : "narrow hips";
  const muscle =
    x.muscleLevel < 25
      ? "little visible muscle tone"
      : x.muscleLevel < 45
        ? "light natural muscle tone"
        : x.muscleLevel < 65
          ? "toned, with athletic definition visible in the arms and legs"
          : x.muscleLevel < 80
            ? "clearly athletic and muscular, realistic gym-goer build"
            : "very muscular, heavily gym-trained (realistic, not bodybuilder-extreme)";
  const fat = { even: "soft tissue distributed evenly", lower: "softness concentrated in the hips and thighs", belly: "a little softness around the belly", upper: F ? "fuller bust and upper arms" : "weight carried in the chest and upper body" }[x.fatDistribution];
  const bust = F && x.cup ? BUST_EN[x.cup] : "";
  const figure = x.figure == null ? "" : x.figure >= 80 ? "very well-proportioned, attractive figure" : x.figure >= 60 ? "nicely balanced proportions" : x.figure >= 35 ? "ordinary proportions" : "plain, unflattering proportions";
  const thigh = x.thighCm / x.heightCm > 0.33 ? "solid thighs" : x.thighCm / x.heightCm < 0.29 ? "slender thighs" : "average thighs";
  return [
    `${x.heightCm} cm, about ${x.weightKg} kg (BMI ${r1(bmi)}): ${BODY_TYPE_EN[x.bodyType]} build on a ${x.frameType} frame, ${x.silhouette}-shaped silhouette.`,
    `${cap(shoulders)} shoulders, ${bust ? `${bust}, ` : ""}${waist}, ${hips}, ${thigh}; ${muscle}; ${fat}${figure ? `; ${figure}` : ""}.`,
    `Legs about ${Math.round(x.legRatio * 100)}% of height (realistic, NOT elongated), roughly ${x.headToBody}-heads-tall proportions of an ordinary Korean ${ageWord(b.age)} ${F ? "woman" : "man"}, ${x.neckLength} neck, ${x.handSize} hands.`,
  ].join(" ");
}

const BUST_EN: Record<Cup, string> = {
  AA: "a very small, flat bust",
  A: "a small bust",
  B: "a modest bust",
  C: "an average, natural bust",
  D: "a full bust",
  E: "a large, full bust",
  F: "a very full bust",
  G: "a very large bust",
  H: "a very large, heavy bust",
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ───────── 외모 수준 ───────── */

// 게임은 히로인 외모를 플레이어 수준에 맞춘다 (0~100). 화면의 얼굴 점수 구간과 같게 나눈다:
//   45 미만 평범(낮음) / 45~74 평타(보통: 한국 인스타 셀카에서 흔히 보는 예쁜 얼굴) / 75 이상 예쁨·잘생김(높음: 첫눈에 기억에 남는 '비주얼' 급, 88 이상은 더 화려하게)
// 실제 인물·연예인을 닮게 하지 않는다. 사진 자체는 늘 평범한 폰 사진이다.

/** 외모 수준을 정하지 않았을 때 (기본 캐릭터·직접 만든 캐릭터): 예쁜 쪽 */
export const DEFAULT_LOOKS = 85;
/** 기본 캐릭터(히로인)는 이 아래로 내려가지 않는다 */
export const BUILTIN_LOOKS_FLOOR = 82;
export type AppealTier = "plain" | "average" | "pretty" | "veryPretty";
export const appealTier = (looks: number): AppealTier => (looks < 45 ? "plain" : looks < 75 ? "average" : looks < 88 ? "pretty" : "veryPretty");
export const looksOf = (b: Pick<LookBasics, "looks">) => Math.round(clamp(Number(b.looks ?? DEFAULT_LOOKS), 0, 100));

function ageBand(age: number) {
  return age <= 25 ? "early-to-mid-20s" : age <= 29 ? "late-20s" : age <= 39 ? "30-something" : `${age}-year-old`;
}

// 외모 수준 묘사는 "얼마나 예쁘고 다듬어졌는지"만 말한다. 눈·쌍꺼풀·입술·얼굴형·얼굴 크기 같은 구조는 넣지 않는다
// (넣으면 사용자가 고른 무쌍·작은 얼굴·분위기와 부딪혀 매번 같은 얼굴이 나온다)
/**
 * 요즘 한국 인스타 셀카 화장. 캐릭터마다 다르게: 얼굴상·분위기에 맞는 계열을 고른다 (모두 같은 화장이면 얼굴도 같아 보인다).
 * 눈·코·입 구조는 FACE를 따르고 화장만 정한다. 모두 "Korean selfie makeup — " 로 시작한다 (사진 프롬프트가 이걸로 알아본다).
 */
export const MAKEUP_PRESETS = {
  pinkBlush:
    "Korean selfie makeup — pink ulzzang: pale dewy 'glass skin' base with a soft-focus finish, strong soft-pink blush across both cheeks and the bridge of the nose, a tiny glowing highlight on the nose tip, softly highlighted aegyo-sal, defined lower lashes and a short soft puppy eyeliner, light-brown circle lenses, natural straight brows, small plump glossy pink gradient lips",
  coolChic:
    "Korean selfie makeup — cool chic: matte-satin porcelain base, cool-toned taupe shadow, a sharp extended black eyeliner flick that lifts the outer corners, separated lashes, light grey or no lenses, defined straight brows, very little blush, a soft contour under the cheekbones, MLBB rose or deep red blurred lips",
  glassNatural:
    "Korean selfie makeup — clean glass skin: luminous thin base where real skin texture still shows, barely-there peach flush, brown mascara, a thin tight-line liner, softly brushed-up brows, a hint of aegyo-sal shimmer, sheer coral or nude-pink juicy lip oil",
  warmBrown:
    "Korean selfie makeup — warm brown: satin base, warm brown and orange shadow blended softly, a smudged brown liner, apricot blush high on the cheeks, groomed natural brows, a matte brick-orange or MLBB brown lip",
  dollyGlitter:
    "Korean selfie makeup — dolly glitter: bright pale base, peachy-pink blush on the apples and nose tip, sparkling glitter on the aegyo-sal and lid center, a long puppy eyeliner, fluttery lower lashes, big light-brown circle lenses, soft arched brows, a glossy plump jelly pink lip",
} as const;
export type MakeupPreset = keyof typeof MAKEUP_PRESETS;
export const LIGHT_SELFIE_MAKEUP =
  "Korean selfie makeup — light daily: dewy pale base, soft pink or peach flush on the cheeks and nose, softly highlighted aegyo-sal, brown mascara, glossy pink gradient lips";

/** 얼굴상·분위기로 화장 계열을 고른다 (같은 시드면 같은 결과) */
export function pickMakeupPreset(face: Pick<Face, "faceType" | "vibe" | "impression">, seed: string): MakeupPreset {
  const v = `${face.vibe ?? ""} ${face.impression ?? ""}`;
  // 청순·맑은 분위기를 먼저 본다 ("calm", "cool water" 같은 말 때문에 시크 화장으로 가지 않게)
  if (/pure|innocent|clean|fresh|natural|청순|맑|순수|단아/i.test(v)) return "glassNatural";
  if (/cold|chic|aloof|sharp|도도|시크|차가/i.test(v)) return "coolChic";
  if (/warm|retro|vintage|따뜻|레트로/i.test(v)) return "warmBrown";
  if (/cute|lovely|playful|귀여|러블리|발랄/i.test(v)) return rng(`mk:${seed}`)() < 0.5 ? "dollyGlitter" : "pinkBlush";
  const byType: Record<FaceType, MakeupPreset[]> = {
    고양이상: ["coolChic", "coolChic", "warmBrown"],
    여우상: ["coolChic", "warmBrown", "coolChic"],
    강아지상: ["pinkBlush", "dollyGlitter", "glassNatural"],
    토끼상: ["dollyGlitter", "pinkBlush", "pinkBlush"],
    사슴상: ["glassNatural", "pinkBlush", "glassNatural"],
    곰상: ["glassNatural", "warmBrown", "pinkBlush"],
    공룡상: ["warmBrown", "coolChic", "glassNatural"],
  };
  const list = byType[face.faceType] ?? ["pinkBlush"];
  return list[Math.floor(rng(`mk:${seed}`)() * list.length) % list.length];
}

/** 예전에 저장된 외형의 기본 화장 문구들 (불러올 때 캐릭터에 맞는 계열로 바꾼다) */
const OLD_DEFAULT_MAKEUPS = new Set([
  "polished but natural makeup: luminous light base, soft contour, light shimmer on the lids, a subtle eyeliner wing, glossy rosy or berry lips",
  "light natural Korean daily makeup: light dewy base, natural flush on the cheeks, soft straight brows, glossy pink or coral gradient lips",
  "trendy Korean Instagram selfie makeup: pale dewy 'glass skin' base with a soft-focus finish, strong soft-pink blush across both cheeks and the bridge of the nose, a tiny glowing highlight on the nose tip, softly highlighted aegyo-sal (the puffy fold under the eyes), defined lower lashes and a short soft puppy eyeliner, light-brown circle lenses that make the eyes look big and glossy, natural straight brows, small plump glossy pink gradient lips",
  "light Korean Instagram selfie makeup: dewy pale base, soft pink blush on the cheeks and nose, softly highlighted aegyo-sal, light-brown circle lenses, glossy pink gradient lips",
]);

/** 예전 기본 화장 문구를 쓰는 여성 외형을 그 캐릭터에 맞는 셀카 화장 계열로 바꾼다 (사용자가 직접 정한 화장은 그대로) */
export function upgradeMakeup(look: Look, b: Pick<LookBasics, "gender" | "age" | "looks">): Look {
  if (gk(b) !== "F" || b.age > 31) return look;
  const m = look.fashion?.makeup ?? "";
  if (!OLD_DEFAULT_MAKEUPS.has(m)) return look;
  const tier = appealTier(look.face?.appeal ?? looksOf(b));
  const next = tier === "pretty" || tier === "veryPretty" ? MAKEUP_PRESETS[pickMakeupPreset(look.face, look.seed)] : LIGHT_SELFIE_MAKEUP;
  return { ...look, fashion: { ...look.fashion, makeup: next } };
}

const MID_F =
  "youthful Korean Instagram-selfie prettiness: clear, bright 'glass skin' with a natural pink flush on the cheeks, well-balanced harmonious features, a small face framed by soft hair, neat brows, glossy pink lips and light Korean selfie makeup";
const MID_M = "clear skin, neat well-balanced features, tidy brows and light everyday grooming";
const HIGH_F =
  "a striking, memorable 'visual center' beauty in the current Korean Instagram 'ulzzang' style that stands out at first glance: a very small, short face that looks delicate and is framed by hair, pale flawless dewy skin with a soft pink flush, every feature refined and in perfect harmony, a slender neck, the eyes the clear big glossy focal point — the kind of face people turn to look at, yet still a real person";
const HIGH_M = "a strikingly handsome face: clear skin, refined well-defined features in perfect harmony, a slender neck and model-like proportions";

/** 외모 수준에 맞는 묘사. 낮아도 존중하는 사실적인 묘사로 */
export function appealText(appeal: number, b: Pick<LookBasics, "age" | "gender">): string {
  const F = gk(b) === "F";
  const who = `${ageBand(b.age)} Korean ${F ? "woman" : "man"}`;
  const a = /^[aeiou]/i.test(who) ? "an" : "a";
  const real = "Still a real adult person in a natural phone photo — not a stage, magazine or ad look, and not resembling any real celebrity. This level only sets how attractive and polished the person looks: the face STRUCTURE (face shape, eyes and eyelids, nose, lips, jaw, head size) and the mood stay exactly as described above.";
  switch (appealTier(appeal)) {
    case "plain":
      return `APPEARANCE LEVEL (plain): an ordinary, plain-looking ${who} — average, slightly uneven and less harmonious features, ${F ? "simple basic makeup" : "no grooming beyond the basics"}, some natural skin texture. A real everyday person who is neat and clean; not a caricature, not unkempt, no exaggerated flaws. The face structure and head size stay exactly as described above.`;
    case "average":
      return `APPEARANCE LEVEL (typical pretty, mid): ${a} ${who} with ${F ? MID_F : MID_M}. ${real}`;
    case "pretty":
      // 75~87: 화면의 '예쁨' 구간이라 높은 단계 묘사를 쓰되 조금 덜 화려하게
      return `APPEARANCE LEVEL (high): ${a} ${who} with ${F ? HIGH_F : HIGH_M}, a little softer and less glamorous than the very top level. ${real}`;
    default:
      return `APPEARANCE LEVEL (high): ${a} ${who} with ${F ? HIGH_F : HIGH_M}. ${real}`;
  }
}

/* ───────── 얼굴 ───────── */

const FACE_TYPE_EN: Record<FaceType, string> = {
  고양이상: "cat-like: sharp almond eyes with clearly lifted outer corners, a cool intense gaze, defined cheekbones, a slim V-line jaw and a small mouth with a defined cupid's bow — chic and a little aloof",
  여우상: "fox-like: long narrow eyes sweeping upward at the outer corners, a sleek straight nose, a sharp slim jaw and a long elegant face — seductive and sophisticated",
  강아지상: "puppy-like: big round eyes with gently drooping outer corners, soft rounded cheeks, a short rounded nose tip and a soft jaw — warm, friendly and a little innocent",
  토끼상: "bunny-like: big round sparkling eyes, a short mid-face, a small rounded nose, a small mouth with slightly prominent front teeth when smiling and a short chin — bright and cute",
  곰상: "bear-like: soft rounded features, gentle smaller eyes, full cheeks and a calm warm look — cozy and sturdy",
  사슴상: "deer-like: large clear moist eyes with a straight eye line, a slim gentle oval face, a slender neck and a delicate nose — pure, calm and elegant",
  공룡상: "dinosaur-like: long strong features, sharp eyes, a high nose bridge and a defined long jaw — bold and striking",
};
const FACE_TYPE_KO: Record<FaceType, string[]> = {
  고양이상: ["새침한", "도도해 보이는", "눈매가 또렷한"],
  여우상: ["세련된", "날렵한", "분위기 있는"],
  강아지상: ["순한", "다정해 보이는", "웃는 게 예쁜"],
  토끼상: ["귀여운", "앳된", "말간"],
  곰상: ["푸근한", "듬직한", "편안한"],
  사슴상: ["맑은", "청순한", "차분한"],
  공룡상: ["시원한", "선이 굵은", "남자다운"],
};

type FaceTpl = Partial<{ [K in keyof Face]: readonly string[] }>;
const FACE_TPL: Record<FaceType, FaceTpl> = {
  고양이상: { eyeTilt: ["up"], eyeShape: ["almond", "upturned"], eyeSize: ["medium"], jawline: ["defined", "v-line"], shape: ["oval", "heart", "diamond"], noseHeight: ["medium", "high"], browShape: ["angled", "straight"], lipThickness: ["medium", "thin"] },
  여우상: { eyeTilt: ["up"], eyeShape: ["narrow", "upturned"], eyeSize: ["small", "medium"], jawline: ["v-line", "defined"], shape: ["oval", "diamond", "oblong"], noseHeight: ["high"], noseTip: ["pointed"], chinLength: ["medium", "long"], cheekbones: ["high", "medium"] },
  강아지상: { eyeTilt: ["down", "neutral"], eyeShape: ["droopy", "round"], eyeSize: ["large", "medium"], jawline: ["soft", "rounded"], shape: ["round", "oval"], noseTip: ["rounded", "button"], cheekVolume: ["medium", "high"], browShape: ["soft arch", "straight"] },
  토끼상: { eyeTilt: ["neutral"], eyeShape: ["round"], eyeSize: ["large"], jawline: ["soft", "v-line"], shape: ["oval", "heart"], philtrum: ["short"], noseLength: ["short"], noseTip: ["button", "rounded"], lipThickness: ["medium", "thick"] },
  곰상: { eyeTilt: ["neutral", "down"], eyeShape: ["round", "narrow"], eyeSize: ["small", "medium"], jawline: ["rounded", "soft", "angular"], shape: ["round", "square"], cheekVolume: ["high", "medium"], browThickness: ["thick"], noseTip: ["rounded", "slightly bulbous"] },
  사슴상: { eyeTilt: ["neutral", "down"], eyeShape: ["almond", "round"], eyeSize: ["large"], jawline: ["soft", "v-line"], shape: ["oval", "oblong"], noseHeight: ["medium", "high"], lipThickness: ["medium"], cheekbones: ["medium"] },
  공룡상: { eyeTilt: ["neutral", "up"], eyeShape: ["narrow", "almond"], eyeSize: ["small", "medium"], jawline: ["angular", "defined"], shape: ["oblong", "square"], noseLength: ["long"], noseHeight: ["high"], chinLength: ["long"], browThickness: ["thick"], browShape: ["straight", "angled"] },
};

const MARKS = [
  "a small mole under the left eye",
  "a tiny mole on the right cheek",
  "a faint beauty mark above the left corner of the lip",
  "light freckles across the nose bridge",
  "a small mole on the right side of the neck",
  "a tiny mole near the right eyebrow tail",
  "a small mole below the right corner of the mouth",
  "a faint chickenpox scar on the forehead",
];
const ASYM = [
  "left eye very slightly smaller than the right",
  "right eyebrow sits a little higher than the left",
  "smile lifts a bit more on the left side",
  "nose bridge leans very slightly to the right",
  "left eyelid fold slightly deeper than the right",
  "jaw a touch wider on the right side",
];

export function generateFace(b: LookBasics, seed: string): Face {
  const r = rng(`face:${seed}`);
  const s = signalsOf(b);
  const F = gk(b) === "F";
  const w: Record<FaceType, number> = F
    ? { 고양이상: 18, 여우상: 12, 강아지상: 22, 토끼상: 18, 곰상: 6, 사슴상: 22, 공룡상: 2 }
    : { 고양이상: 14, 여우상: 8, 강아지상: 24, 토끼상: 6, 곰상: 18, 사슴상: 10, 공룡상: 20 };
  if (s.outgoing) {
    w.강아지상 *= 1.6;
    w.토끼상 *= 1.5;
  }
  if (s.calm || s.shy) {
    w.고양이상 *= 1.5;
    w.사슴상 *= 1.6;
    w.여우상 *= 1.3;
  }
  if (s.messy && !F) {
    w.곰상 *= 1.5;
    w.공룡상 *= 1.3;
  }
  const faceType = pickW(r, FACE_TYPES.map((t) => [t, w[t]]));
  const tpl = FACE_TPL[faceType];
  // 얼굴상 템플릿을 70% 확률로 따르고, 나머지는 전체 후보에서 고른다 (같은 얼굴상이라도 다 다르게)
  const f = <K extends keyof Face>(k: K, all: readonly string[]): Face[K] => {
    const t = tpl[k];
    return (t && r() < 0.7 ? pick(r, t) : pick(r, all)) as Face[K];
  };
  const tan = athleticOf(s) * 0.6 + s.outdoor * 0.4;
  const face: Face = {
    faceType,
    shape: f("shape", ["oval", "round", "oblong", "square", "heart", "diamond"]),
    ratio: 0,
    foreheadWidth: f("foreheadWidth", ["small", "medium", "medium", "large"]),
    foreheadHeight: f("foreheadHeight", ["low", "medium", "medium", "high"]),
    eyeSize: f("eyeSize", ["small", "medium", "large"]),
    eyeSpacing: f("eyeSpacing", ["close", "average", "average", "wide"]),
    eyeTilt: f("eyeTilt", ["down", "neutral", "up"]),
    eyeShape: f("eyeShape", ["almond", "round", "narrow", "droopy", "upturned"]),
    eyelid: pickW(r, [
      ["monolid", 25],
      ["inner double", 35],
      ["double", 30],
      ["hooded", 10],
    ]),
    browShape: f("browShape", ["straight", "soft arch", "arched", "angled"]),
    browThickness: f("browThickness", F ? ["thin", "medium", "medium", "thick"] : ["medium", "thick", "thick"]),
    noseLength: f("noseLength", ["short", "medium", "medium", "long"]),
    noseHeight: f("noseHeight", ["low", "medium", "medium", "high"]),
    noseTip: f("noseTip", ["rounded", "button", "pointed", "slightly bulbous"]),
    lipThickness: f("lipThickness", ["thin", "medium", "medium", "thick"]),
    lipWidth: f("lipWidth", ["small", "medium", "medium", "large"]),
    philtrum: f("philtrum", ["short", "medium", "medium", "long"]),
    jawline: f("jawline", F ? ["soft", "rounded", "v-line", "defined"] : ["rounded", "defined", "angular", "soft"]),
    chinLength: f("chinLength", ["short", "medium", "medium", "long"]),
    cheekbones: f("cheekbones", ["low", "medium", "medium", "high"]),
    cheekVolume: f("cheekVolume", b.age <= 23 ? ["medium", "high", "medium"] : ["low", "medium", "medium"]),
    skinTone: pickW(r, [
      ["fair cool", 15],
      ["fair neutral", 30 * (1 - tan * 0.6)],
      ["light warm", 30],
      ["medium warm", 15 + tan * 30],
      ["tan", 3 + tan * 25],
      ["deep tan", 0.3 + tan * 6],
    ]),
    skinTexture: pick(r, ["clear with visible pores", "slightly oily t-zone", "dry patches", "a few faint acne marks", "light freckling"]),
    marks: pickN(r, F ? MARKS : MARKS.filter((m) => !m.includes("beauty mark")), pickW(r, [[0, 50], [1, 40], [2, 10]])),
    asymmetry: pick(r, ASYM),
    defaultExpression: s.outgoing ? pick(r, ["bright open smile", "slight closed-mouth smile"]) : s.calm || s.shy ? pick(r, ["calm neutral", "slight closed-mouth smile", "cool deadpan"]) : pick(r, ["slight closed-mouth smile", "calm neutral", "sleepy relaxed", "subtle pout"]),
    impression: "",
    description: "",
  } as Face;
  // 20대 초중반은 인중이 길거나 얼굴이 아주 긴 쪽을 덜 고른다 (나이 들어 보이지 않게)
  if (b.age <= 24 && face.philtrum === "long" && r() < 0.6) face.philtrum = "medium";
  if (b.age <= 24 && face.shape === "oblong" && r() < 0.4) face.shape = "oval";
  applyAppeal(face, looksOf(b), F, r);
  face.ratio = r2(clamp({ oval: 1.38, round: 1.25, oblong: 1.5, square: 1.3, heart: 1.36, diamond: 1.4 }[face.shape] + normal(r, 0, 0.03), 1.2, 1.55));
  face.impression = `${pick(r, FACE_TYPE_KO[faceType])} ${faceType}`;
  // 얼굴 크기: 여성은 거의 작은 얼굴(소두), 남성은 보통이 많다
  face.size = F ? (r() < 0.85 ? "small" : "medium") : r() < 0.35 ? "small" : "medium";
  return normalizeFace(face, b);
}

/** 외모 수준에 맞게 얼굴 특징을 기울인다 (높을수록 기준 얼굴 쪽으로). 같은 시드면 같은 결과 */
type FaceTarget = Partial<{ [K in keyof Face]: readonly Face[K][] }>;
const TARGET_F: Record<AppealTier, FaceTarget> = {
  plain: {
    eyeSize: ["small", "medium"],
    eyelid: ["monolid", "hooded", "monolid"],
    shape: ["round", "square"],
    cheekVolume: ["high"],
    jawline: ["rounded", "soft"],
    noseTip: ["rounded", "slightly bulbous"],
    skinTexture: ["slightly uneven tone with visible pores", "a few faint acne marks", "slightly oily t-zone"],
    foreheadWidth: ["medium", "large"],
  },
  average: {
    shape: ["oval", "round"],
    chinLength: ["short"],
    eyeSize: ["large"],
    eyelid: ["double", "inner double"],
    eyeShape: ["round", "almond"],
    browShape: ["straight"],
    skinTexture: ["clear, smooth with a natural glow"],
    cheekVolume: ["medium", "high"],
    noseTip: ["rounded", "button"],
    noseLength: ["short", "medium"],
    philtrum: ["short"],
    jawline: ["soft", "v-line"],
    lipThickness: ["medium", "thick"],
  },
  pretty: {
    shape: ["oval", "heart"],
    chinLength: ["short", "medium"],
    eyeSize: ["large"],
    eyelid: ["double", "inner double"],
    eyeShape: ["almond", "round", "upturned"],
    browShape: ["straight", "soft arch"],
    skinTexture: ["clear, smooth with a natural glow"],
    cheekVolume: ["medium"],
    noseHeight: ["medium", "high"],
    noseTip: ["pointed", "button"],
    noseLength: ["short", "medium"],
    philtrum: ["short"],
    jawline: ["v-line", "soft", "rounded"],
    lipThickness: ["medium", "thick"],
  },
  veryPretty: {
    shape: ["oval", "heart"],
    chinLength: ["short", "medium"],
    eyeSize: ["large"],
    eyelid: ["double"],
    eyeShape: ["almond", "upturned", "round"],
    browShape: ["straight", "soft arch"],
    skinTexture: ["clear, smooth with a natural glow"],
    skinTone: ["fair cool", "fair neutral"],
    cheekVolume: ["low", "medium"],
    cheekbones: ["medium"],
    noseHeight: ["high"],
    noseTip: ["pointed"],
    noseLength: ["medium", "short"],
    philtrum: ["short"],
    jawline: ["v-line", "soft", "defined"],
    lipThickness: ["thick"],
    lipWidth: ["medium"],
    foreheadWidth: ["small", "medium"],
  },
};
const TARGET_M: Record<AppealTier, FaceTarget> = {
  plain: TARGET_F.plain,
  average: { eyeSize: ["large", "medium"], eyelid: ["double", "inner double"], skinTexture: ["clear with visible pores", "clear, smooth with a natural glow"], skinTone: ["fair neutral", "fair cool", "light warm"], jawline: ["soft", "defined"], noseTip: ["rounded", "pointed"], browShape: ["straight"] },
  pretty: { eyeSize: ["large", "medium"], eyelid: ["double"], skinTexture: ["clear with visible pores", "clear, smooth with a natural glow"], jawline: ["defined", "v-line"], noseHeight: ["high"], noseTip: ["pointed"], shape: ["oval"] },
  veryPretty: { eyeSize: ["large"], eyelid: ["double"], skinTexture: ["clear, smooth with a natural glow"], skinTone: ["fair neutral", "fair cool"], jawline: ["defined", "v-line"], noseHeight: ["high"], noseTip: ["pointed"], shape: ["oval"], chinLength: ["medium"], foreheadWidth: ["small", "medium"] },
};

function applyAppeal(face: Face, appeal: number, F: boolean, r: () => number) {
  face.appeal = appeal;
  const tier = appealTier(appeal);
  // 75 이상(예쁨)은 높은 단계 기준 얼굴 쪽으로 (88 미만은 조금 덜 강하게)
  const target = (F ? TARGET_F : TARGET_M)[tier === "pretty" ? "veryPretty" : tier];
  const p = tier === "plain" ? 0.7 : tier === "average" ? 0.75 : tier === "pretty" ? 0.85 : 0.95;
  for (const k of Object.keys(target) as (keyof Face)[]) {
    const vals = target[k] as readonly unknown[] | undefined;
    if (!vals?.length || vals.includes(face[k]) || r() >= p) continue;
    (face as Record<string, unknown>)[k] = vals[Math.floor(r() * vals.length) % vals.length];
  }
  // 평범한 얼굴에 '날렵한 여우상' 같은 인상은 어울리지 않는다
  if (tier === "plain" && (face.faceType === "여우상" || face.faceType === "고양이상") && r() < 0.7) face.faceType = pick(r, ["곰상", "강아지상", "토끼상"] as const);
  if (tier !== "plain") face.marks = face.marks.filter((m) => !/scar|freckl|neck/.test(m)).slice(0, 1);
  if (tier === "veryPretty" || tier === "pretty") face.marks = face.marks.filter((m) => /beauty mark|mole under the left eye|near the right eyebrow/.test(m));
}

export function normalizeFace(face: Face, b: Pick<LookBasics, "age" | "gender" | "looks">): Face {
  const x = { ...face, marks: (face.marks ?? []).slice(0, 4).map((m) => String(m).slice(0, 80)) };
  x.appeal = Math.round(clamp(Number(face.appeal ?? looksOf(b)), 0, 100));
  x.ratio = r2(clamp(Number(x.ratio) || 1.35, 1.2, 1.55));
  x.asymmetry = String(x.asymmetry ?? "").slice(0, 120);
  x.impression = String(x.impression ?? "").slice(0, 40);
  x.size = x.size ?? defaultFaceSize(b);
  x.vibe = x.vibe ? String(x.vibe).slice(0, 200) : undefined;
  x.description = describeFace(x, b);
  return x;
}

/** 얼굴 크기를 정하지 않은 예전 외형: 여성은 작은 얼굴, 남성은 보통 */
export const defaultFaceSize = (b: Pick<LookBasics, "gender">): FaceSize => (gk(b) === "F" ? "small" : "medium");

/** 얼굴(머리) 크기 묘사: 이미지 모델이 얼굴을 크게 그리는 버릇을 막는다 */
export function faceSizeText(size: FaceSize, F: boolean): string {
  if (size === "small")
    // 사용자 요청: 얼굴을 더 작게 (30% → 추가로 35%). 어깨 대비 얼굴 폭 3.3배 → 약 4배, 9등신 안팎
    return `VERY SMALL HEAD AND TINY FACE (Korean '소두', idol-like), about 35% smaller than an ordinary woman's face for the same body: a narrow, short face (the shoulders are about ${F ? "3.8–4.2" : "3.4–3.8"} times the face width, the face clearly narrower than the neck-to-shoulder line on each side), a compact jaw and short chin, about 9 heads tall in full-body shots; the head looks noticeably small and neat next to the shoulders in every photo; never an oversized head or a big, wide face, even in close selfies (no wide-angle enlargement of the face)`;
  if (size === "large") return "a relatively large head and broad face for the body, about 6.8 heads tall";
  return "an average-sized head in natural proportion to the shoulders, about 7.3 heads tall; not an oversized head";
}

function faceAgeCue(age: number) {
  if (age <= 21) return "fresh early-twenties adult face (age " + age + "), youthful fuller cheeks, no lines — clearly an adult, never childlike";
  if (age <= 24) return `early-twenties adult face (age ${age}), youthful but clearly adult, no aging lines`;
  if (age <= 29) return `mid-to-late-twenties face (age ${age}), natural adult maturity`;
  if (age <= 34) return `early-thirties face (age ${age}), subtle maturity such as faint smile lines, not aged-up`;
  return `face of a ${age}-year-old, natural age signs appropriate to that age`;
}

export function describeFace(x: Face, b: Pick<LookBasics, "age" | "gender" | "looks">): string {
  const eyes = `${x.eyeSize} ${x.eyeShape} eyes with ${x.eyelid === "monolid" ? "monolids" : x.eyelid === "inner double" ? "inner (tapered) double eyelids" : x.eyelid === "hooded" ? "hooded lids" : "clear double eyelids"}, ${x.eyeTilt === "up" ? "slightly upturned outer corners" : x.eyeTilt === "down" ? "slightly downturned outer corners" : "level eye line"}, ${x.eyeSpacing} spacing`;
  const nose = `${x.noseLength} nose with a ${x.noseHeight} bridge and ${x.noseTip} tip`;
  const lips = `${x.lipThickness === "thick" ? "full" : x.lipThickness} ${x.lipWidth}-width lips, ${x.philtrum} philtrum`;
  return [
    `${cap(x.shape)} face (length-to-width about ${x.ratio}), ${x.foreheadWidth} ${x.foreheadHeight}-set forehead; ${eyes}; ${x.browThickness} ${x.browShape} brows; ${nose}; ${lips};`,
    `${x.jawline} jawline with a ${x.chinLength} chin, ${x.cheekbones} cheekbones and ${x.cheekVolume} cheek volume; ${x.skinTone} skin, ${x.skinTexture}.`,
    x.marks.length ? `Distinctive marks: ${x.marks.join("; ")}.` : "",
    `Natural asymmetry: ${appealTier(x.appeal ?? looksOf(b)) === "plain" ? x.asymmetry : `${x.asymmetry} (barely noticeable)`}. Korean "${FACE_TYPE_EN[x.faceType]}" impression. Usual expression: ${x.defaultExpression}. ${faceAgeCue(b.age)}.`,
    `Head size: ${faceSizeText(x.size ?? defaultFaceSize(b), gk(b) === "F")}.`,
    x.vibe ? `Overall mood and vibe of the person (keep it in every photo through expression, gaze and styling): ${x.vibe}.` : "",
    appealText(x.appeal ?? looksOf(b), b),
  ]
    .filter(Boolean)
    .join(" ");
}

/* ───────── 머리 ───────── */

type HairTpl = Omit<Hair, "color" | "dyed" | "thickness" | "volume" | "situational" | "description"> & { w: (b: LookBasics, s: Signals) => number };

const HAIR_F: HairTpl[] = [
  { length: "chest", bangs: "see-through", parting: "center", texture: "straight", usualStyle: "long straight hair worn down with airy see-through bangs over the forehead, a few flyaways", w: (b) => (b.age <= 27 ? 26 : 10) },
  { length: "chest", bangs: "curtain", parting: "center", texture: "slight wave", usualStyle: "long layered 'hush cut' with curtain bangs framing the face, ends flipped slightly outward", w: (b, s) => (b.age <= 28 ? 18 : 6) + s.fashion * 8 },
  { length: "collarbone", bangs: "side-swept", parting: "side", texture: "c-curl perm", usualStyle: "collarbone-length hair with a soft C-curl at the ends, tucked behind one ear", w: () => 18 },
  { length: "shoulder", bangs: "none", parting: "6:4", texture: "straight", usualStyle: "neat shoulder-length straight cut, low-maintenance", w: (b, s) => 8 + (b.age >= 28 ? 10 : 0) + s.office * 6 },
  { length: "chin", bangs: "full", parting: "none", texture: "straight", usualStyle: "chin-length bob with full blunt bangs", w: (b, s) => 6 + s.creative * 6 },
  { length: "chest", bangs: "none", parting: "center", texture: "wavy", usualStyle: "long loose waves (build perm), center part", w: (b) => (b.age >= 23 ? 12 : 5) },
  { length: "chest", bangs: "see-through", parting: "center", texture: "straight", usualStyle: "long straight hair usually pulled into a high ponytail, baby hairs at the temples", w: (b, s) => 4 + athleticOf(s) * 30 },
  { length: "ear", bangs: "side-swept", parting: "side", texture: "straight", usualStyle: "short layered cut around the ears, slightly tousled", w: (b, s) => 3 + s.creative * 3 + athleticOf(s) * 4 },
  { length: "shoulder", bangs: "none", parting: "side", texture: "straight", usualStyle: "plain shoulder-length hair, a little flat, simply tucked behind the ears, not styled", w: (b) => (appealTier(looksOf(b)) === "plain" ? 60 : 0) },
  { length: "waist", bangs: "see-through", parting: "center", texture: "straight", usualStyle: "long, very glossy straight hair worn down, sleek and well-kept, with airy see-through bangs over the forehead", w: (b) => (appealTier(looksOf(b)) === "veryPretty" ? 9 : 0) },
  { length: "waist", bangs: "none", parting: "center", texture: "straight", usualStyle: "long, very glossy straight hair worn down, sleek and well-kept, tucked behind one ear", w: (b) => (appealTier(looksOf(b)) === "veryPretty" ? 6 : 0) },
  // 획일화 방지: 예쁜 캐릭터도 단발·허쉬컷·옆 앞머리 등 다양하게
  { length: "chin", bangs: "see-through", parting: "center", texture: "c-curl perm", usualStyle: "chin-length bob with a soft C-curl at the ends and wispy see-through bangs", w: (b) => (appealTier(looksOf(b)) === "plain" ? 2 : 16) },
  { length: "shoulder", bangs: "curtain", parting: "center", texture: "wavy", usualStyle: "shoulder-length layered hush cut with soft waves and curtain bangs", w: (b) => (appealTier(looksOf(b)) === "plain" ? 2 : 14) },
  { length: "chest", bangs: "side-swept", parting: "side", texture: "slight wave", usualStyle: "long layered hair with side-swept bangs and loose waves, a deep side part", w: (b) => (appealTier(looksOf(b)) === "plain" ? 3 : 13) },
  { length: "ear", bangs: "full", parting: "none", texture: "straight", usualStyle: "short ear-length bob with full blunt bangs, neat and chic", w: (b) => (appealTier(looksOf(b)) === "plain" ? 1 : 7) },
  // 요즘 셀카 머리: 부스스한 웨이브 + 시스루 앞머리 + 얼굴 옆을 덮는 잔머리 (얼굴이 작아 보인다)
  { length: "chest", bangs: "see-through", parting: "center", texture: "wavy", usualStyle: "long, soft, slightly messy waves with wispy see-through bangs and long face-framing strands that fall over the outer cheeks, making the face look small", w: (b) => (b.age > 29 ? 2 : appealTier(looksOf(b)) === "veryPretty" ? 24 : appealTier(looksOf(b)) === "pretty" ? 20 : appealTier(looksOf(b)) === "average" ? 14 : 0) },
  { length: "collarbone", bangs: "curtain", parting: "center", texture: "slight wave", usualStyle: "collarbone-length soft layered hair with curtain bangs and face-framing side strands curving toward the chin, slightly messy", w: (b) => (b.age > 29 ? 2 : appealTier(looksOf(b)) === "plain" ? 0 : 16) },
];
const HAIR_M: HairTpl[] = [
  { length: "short", bangs: "comma", parting: "6:4", texture: "down perm", usualStyle: "comma-hair style: bangs swept into a soft comma curve exposing part of the forehead, sides pressed with a down perm", w: (b) => (b.age <= 29 ? 24 : 8) },
  { length: "short", bangs: "none", parting: "side", texture: "straight", usualStyle: "two-block cut with the forehead showing, lightly styled up with wax", w: (b, s) => 14 + s.office * 12 },
  { length: "very short", bangs: "none", parting: "none", texture: "straight", usualStyle: "sporty short crop, very short sides, easy to wash", w: (b, s) => 6 + athleticOf(s) * 26 },
  { length: "ear", bangs: "curtain", parting: "center", texture: "slight wave", usualStyle: "center-parted curtain hair with a soft wave, ear length", w: (b, s) => 8 + s.fashion * 10 + s.music * 6 },
  { length: "short", bangs: "full", parting: "none", texture: "straight", usualStyle: "see-through dandy cut with bangs down over the forehead, unstyled", w: (b, s) => (b.age <= 25 ? 16 : 6) + s.gamer * 6 + s.student * 5 },
  { length: "buzz", bangs: "none", parting: "none", texture: "straight", usualStyle: "buzz cut", w: () => 2 },
  { length: "short", bangs: "full", parting: "none", texture: "straight", usualStyle: "plain short haircut, a bit overgrown and unstyled", w: (b) => (appealTier(looksOf(b)) === "plain" ? 50 : 0) },
];

/** 외모 단계별로 어울리는 머리를 더 자주 고른다 (높음: 길고 윤기 나는 생머리, 보통: 앞머리 있는 긴 머리·허쉬컷) */
function hairTierWeight(t: HairTpl, tier: AppealTier): number {
  const long = t.length === "chest" || t.length === "waist";
  if (tier === "veryPretty") return long && t.texture === "straight" ? 6 : long ? 1.5 : 0.3;
  if (tier === "average" || tier === "pretty") return long && t.bangs !== "none" ? 4 : long ? 1.5 : 0.3;
  return /plain/.test(t.usualStyle) ? 3 : long ? 0.4 : 1;
}

export function generateHair(b: LookBasics, seed: string, fashionInterest = 50): Hair {
  const r = rng(`hair:${seed}`);
  const s = signalsOf(b);
  const F = gk(b) === "F";
  const tier = appealTier(looksOf(b));
  const tpl = pickW(r, (F ? HAIR_F : HAIR_M).map((t) => [t, t.w(b, s) * (F ? hairTierWeight(t, tier) : 1)] as [HairTpl, number]));
  const dyeChance = clamp(0.15 + fashionInterest / 250 + (b.age <= 26 ? 0.12 : 0) - s.office * 0.15 - (F ? 0 : 0.12) - (F && tier !== "plain" ? 0.25 : 0), 0.03, 0.7);
  // 높은 단계 기준: 길고 윤기 나는 검은 생머리
  const dyed = r() < (F && tier === "veryPretty" ? dyeChance * 0.25 : dyeChance);
  const color = dyed
    ? pick(r, F ? (["ash brown", "milk brown", "chocolate brown", "dark brown", "ash gray"] as const) : (["ash brown", "dark brown", "chocolate brown", "ash gray"] as const))
    : F && tier === "veryPretty"
      ? pick(r, ["natural black", "soft black", "dark brown", "chocolate brown", "ash brown", "milk brown"] as const)
      : pick(r, ["natural black", "natural black", "soft black", "dark brown"] as const);
  const hair: Hair = {
    length: tpl.length,
    bangs: tpl.bangs,
    parting: tpl.parting,
    texture: tpl.texture,
    usualStyle: F && tier === "veryPretty" && tpl.texture === "straight" && !/glossy/.test(tpl.usualStyle) ? `${tpl.usualStyle.replace(/^long straight hair/, "long, very glossy straight hair").replace(", a few flyaways", "")}, sleek and well-kept` : tpl.usualStyle,
    color,
    dyed,
    thickness: F && tier !== "plain" ? pick(r, ["medium", "medium", "thick"] as const) : pick(r, ["thin", "medium", "medium", "thick"] as const),
    volume: F && tier !== "plain" ? pick(r, ["medium", "medium", "high"] as const) : pick(r, ["low", "medium", "medium", "high"] as const),
    situational: F
      ? {
          workout: "tied up in a high ponytail with a plain hair tie, loose strands at the temples",
          home: pick(r, ["twisted up loosely with a claw clip", "loose and a little messy, unstyled"]),
          date: "freshly styled with soft curled ends",
          work: s.gymJob || s.cafeJob ? "tied back in a low ponytail" : "neatly worn down, tucked behind the ears",
        }
      : {
          workout: "damp with sweat and pushed back, or under a cap",
          home: "flat and unstyled",
          date: "styled with a little wax",
          work: "tidy and lightly styled",
        },
    description: "",
  };
  return normalizeHair(hair);
}

/**
 * 사용자가 정한 머리(길이·색·앞머리·결)를 덮어쓴다. 평소 스타일 문장이 덮어쓴 값과 어긋나지 않게
 * 모두 맞는 템플릿이 있으면 그 문장을, 없으면 덮어쓴 값으로 만든 문장을 쓴다.
 */
export function overrideHair(h: Hair, patch: Partial<Pick<Hair, "length" | "color" | "bangs" | "texture">>, b: Pick<LookBasics, "gender">): Hair {
  const p = Object.fromEntries(Object.entries(patch).filter(([, v]) => v)) as typeof patch;
  const x: Hair = { ...h, ...p };
  const shapeChanged = (["length", "bangs", "texture"] as const).some((k) => p[k] && p[k] !== h[k]);
  if (shapeChanged) {
    const tpl = (gk(b) === "F" ? HAIR_F : HAIR_M).find((t) => t.length === x.length && t.bangs === x.bangs && t.texture === x.texture);
    if (tpl) {
      x.usualStyle = tpl.usualStyle;
      x.parting = tpl.parting;
    } else {
      if (x.bangs !== "none" && x.parting === "none") x.parting = "center";
      x.usualStyle = `${x.length}-length ${x.texture} hair worn naturally, ${x.bangs === "none" ? "no bangs, forehead uncovered" : `${x.bangs} bangs`}`;
    }
  }
  if (p.color) x.dyed = !["natural black", "soft black"].includes(p.color);
  return normalizeHair(x);
}

export function normalizeHair(h: Hair): Hair {
  const x = { ...h, usualStyle: String(h.usualStyle ?? "").slice(0, 200) };
  x.description = `${x.color} hair${x.dyed ? " (dyed, slight regrowth at the roots)" : ""}, ${x.length} length, ${x.texture}, ${x.thickness} strands with ${x.volume} volume, ${x.bangs === "none" ? "no bangs" : `${x.bangs} bangs`}, ${x.parting === "none" ? "no visible part" : `${x.parting} part`}. Usually: ${x.usualStyle}.`;
  return x;
}

/* ───────── 패션 ───────── */

const STYLE_PALETTE: Record<FashionStyle, string[]> = {
  스트릿: ["black", "gray", "white", "khaki"],
  캐주얼: ["navy", "gray", "cream", "light-wash"],
  미니멀: ["black", "white", "gray", "beige"],
  빈티지: ["brown", "cream", "olive", "burgundy"],
  Y2K: ["silver", "baby pink", "black", "light blue"],
  캠퍼스룩: ["navy", "cream", "gray", "brown"],
  고프코어: ["olive", "black", "gray", "forest green"],
  시티보이: ["navy", "beige", "white", "olive"],
  걸리시: ["baby pink", "cream", "gray", "lavender"],
  페미닌: ["ivory", "beige", "dusty pink", "camel"],
  모던: ["black", "charcoal", "camel", "white"],
  스포티: ["black", "gray", "navy", "white"],
  클래식: ["navy", "camel", "cream", "brown"],
  아메카지: ["olive", "brown", "navy", "beige"],
  오피스룩: ["navy", "charcoal", "white", "beige"],
  복합: ["black", "cream", "navy", "gray"],
};

export function generateFashion(b: LookBasics, seed: string): FashionProfile {
  const r = rng(`fashion:${seed}`);
  const s = signalsOf(b);
  const F = gk(b) === "F";
  const age = b.age;
  const sc = Object.fromEntries(FASHION_STYLES.map((k) => [k, 1])) as Record<FashionStyle, number>;
  const add = (k: FashionStyle, v: number) => {
    sc[k] += v;
  };
  const addAll = (cond: unknown, list: [FashionStyle, number][]) => {
    if (cond) for (const [k, v] of list) add(k, v);
  };
  const wealth = b.wealth ?? 50;
  // 나이대 기본값
  addAll(age <= 21, [["캠퍼스룩", 6], ["캐주얼", 5], ["스트릿", 4], ["Y2K", 3], ["스포티", 2], ["빈티지", 2], ["미니멀", 2], F ? ["걸리시", 3] : ["시티보이", 3]]);
  addAll(age >= 22 && age <= 24, [["캐주얼", 4], ["스트릿", 4], ["미니멀", 4], ["빈티지", 4], ["Y2K", 3], ["고프코어", 2]]);
  addAll(age >= 22 && age <= 24 && s.student, [["캠퍼스룩", 3]]);
  addAll(age >= 22 && age <= 24, F ? [["걸리시", 2], ["페미닌", 2]] : [["시티보이", 4], ["아메카지", 2]]);
  addAll(age >= 25 && age <= 29, [["캐주얼", 4], ["미니멀", 4], ["모던", 3], ["고프코어", 2], ["스트릿", 2], ["아메카지", 2], ["빈티지", 2], F ? ["페미닌", 3] : ["시티보이", 3]]);
  addAll(age >= 30, [["미니멀", 4], ["모던", 4], ["클래식", 3], ["캐주얼", 3], F ? ["페미닌", 2] : ["아메카지", 2]]);
  addAll(age >= 25, [["오피스룩", s.office ? 4 : 0.5]]);
  // 직업·취미·재력
  addAll(s.gymJob || s.strength || s.endurance, [["스포티", 7], ["고프코어", s.endurance * 3]]);
  addAll(s.sport, [["스포티", 5], ["스트릿", 2]]);
  addAll(s.music || s.cafeJob, [["빈티지", 5], ["아메카지", 2], ["스트릿", 2]]);
  addAll(s.creative, [["스트릿", 2], ["빈티지", 2], ["미니멀", 2], ["캐주얼", 2]]);
  addAll(s.books, [["미니멀", 4], ["클래식", 3], ["모던", 2]]);
  addAll(s.office, [["캐주얼", 3], ["시티보이", F ? 0 : 2]]);
  addAll(s.gamer, [["캐주얼", 2], ["스트릿", 1], ["스포티", 1]]);
  addAll(/등산|캠핑/.test((b.hobbies ?? []).join(" ")), [["고프코어", 6]]);
  addAll(s.fashion, [["스트릿", 2], ["Y2K", 2], ["빈티지", 2], ["미니멀", 2], F ? ["걸리시", 2] : ["시티보이", 2]]);
  addAll(wealth >= 70, [["모던", 2], ["미니멀", 2], ["클래식", 2]]);
  addAll(wealth <= 35, [["캐주얼", 2]]);
  if (!F) {
    sc.걸리시 = 0;
    sc.페미닌 = 0;
  }
  // 20대 초중반 학생에게 출근룩을 기본으로 주지 않는다
  if (age < 25 || s.student) sc.오피스룩 = 0;
  sc.복합 = 0.5;

  const entries = FASHION_STYLES.map((k) => [k, Math.pow(sc[k], 1.6)] as [FashionStyle, number]);
  const primary = pickW(r, entries);
  const secondary = pickW(r, entries.filter(([k]) => k !== primary && k !== "복합"));
  const interest = Math.round(clamp(42 + (F && age < 30 ? 10 : 0) + s.fashion * 32 + s.creative * 6 - s.gamer * 8 - (age >= 30 ? 6 : 0) + r() * 16 - 8, 10, 96));
  const budget = wealth >= 72 ? "high" : wealth >= 42 ? "mid" : "low";
  const fit: FashionProfile["fit"] = ["스트릿", "시티보이", "Y2K", "고프코어"].includes(primary) ? "oversized" : ["미니멀", "모던", "오피스룩", "클래식"].includes(primary) ? "regular" : ["걸리시", "페미닌"].includes(primary) ? "slim" : "mixed";
  const palette = [...new Set([...STYLE_PALETTE[primary].slice(0, 3), ...STYLE_PALETTE[secondary].slice(0, 2)])];
  const young = age < 25;
  const avoid = young
    ? ["office suits or blazers as everyday wear", "luxury designer head-to-toe looks", "long formal coats as the default outer", "corporate business attire", "heavy formal makeup", "fashion-editorial styling"]
    : age < 30
      ? ["luxury-ambassador styling", "fashion-editorial styling", "outfits that look like a teenager's school clothes"]
      : ["styling that reads much older than their age", "teen-trend overload", "fashion-editorial styling"];
  const notes =
    age <= 21
      ? "20대 초반 새내기: 후드·맨투맨·데님·가디건·스니커즈 위주의 캠퍼스·캐주얼"
      : age <= 24
        ? "20대 초중반: 트렌디한 캐주얼·스트릿·미니멀·빈티지, 평범한 SNS 사용자 느낌"
        : age <= 29
          ? "20대 후반: 직업·생활에 맞춘 출퇴근·캐주얼·데이트·운동복"
          : "30대 이상: 직업과 취향 중심, 일부러 나이 들어 보이게 하지 않음";
  const tier = appealTier(looksOf(b));
  const pretty = tier === "pretty" || tier === "veryPretty";
  let makeup = "no makeup (maybe sunscreen and lip balm)";
  if (F) {
    if (tier === "plain") makeup = "simple basic makeup: light cushion base, filled-in brows, a little mascara and a lip tint — nothing elaborate";
    else if (tier === "veryPretty" || tier === "pretty") makeup = age <= 31 ? "__PRESET__" : "polished but natural makeup: luminous light base, soft contour, light shimmer on the lids, a subtle eyeliner wing, glossy rosy or berry lips";
    else if (s.gymJob || athleticOf(s) > 0.6) makeup = "minimal makeup: sunscreen, tinted lip balm, groomed brows";
    else if (age <= 25) makeup = pretty || tier === "average" ? LIGHT_SELFIE_MAKEUP : "light everyday makeup: soft tinted lips, natural brows, thin or no eyeliner, real skin texture visible";
    else if (age <= 29) makeup = "light-to-moderate everyday makeup: even base, soft eyeliner, MLBB lips";
    else makeup = "minimal neat makeup: light base, natural brows, nude lips";
  }
  return { primary, secondary, interest, budget, fit, palette, avoid, notes, makeup, exposure: inferExposure(b) };
}

/**
 * 성격·소개·직업으로 노출 성향을 추정한다 (기본 normal).
 * 장난기·여유·자신감·무대·운동 직업 쪽이면 bold, 차분·수줍음 쪽이면 modest.
 * 만 19~20세는 자동으로 bold가 되지 않는다 (직접 고르면 가능).
 */
export function inferExposure(b: Pick<LookBasics, "age" | "gender" | "job" | "hobbies" | "description" | "personality">): Exposure {
  const text = [b.personality, b.description, b.job, ...(b.hobbies ?? [])].filter(Boolean).join(" ");
  const boldHits = (text.match(/장난기|여유|자신감|당당|대담|섹시|화끈|무대|보컬|밴드|댄서|클럽|파티|트레이너|필라테스|요가|비키니|수영|모델/g) ?? []).length;
  const modestHits = (text.match(/차분|말수가 적|수줍|쑥스|내성적|조용|단정|보수적|낯을/g) ?? []).length;
  if (modestHits > boldHits) return "modest";
  if (boldHits >= 2 && b.age >= 21) return "bold";
  return "normal";
}

/** 패션 프로필에 맞춰 옷장을 만든다 (카테고리별 최소 개수 보장) */
export function generateWardrobe(b: LookBasics, fashion: FashionProfile, seed: string): WardrobeItem[] {
  const r = rng(`wardrobe:${seed}`);
  const s = signalsOf(b);
  const F = gk(b) === "F";
  const kind = jobKindOf(b);
  const jobTag = kind === "office" ? "office" : kind === "gym" || s.gymJob ? "gym" : kind === "cafe" ? "cafe" : null;
  const athletic = athleticOf(s) > 0.3;
  const ok = (t: ItemTemplate) =>
    (!t.g || t.g === (F ? "F" : "M")) && (!t.minAge || b.age >= t.minAge) && (!t.maxAge || b.age <= t.maxAge) && (!t.job || t.job === jobTag) && (!t.occ.includes("workout") || athletic || t.c === "shoes" || r() < 0.5);
  const score = (t: ItemTemplate) => {
    let v = 0.3;
    if (t.styles.includes(fashion.primary)) v += 3;
    if (t.styles.includes(fashion.secondary)) v += 2;
    if (t.job && t.job === jobTag) v += 4;
    if (t.occ.includes("workout") && athletic) v += 2.5;
    if (t.occ.includes("home")) v += 0.8;
    if (t.tier === "high" && fashion.budget === "low") v *= 0.2;
    if (t.tier === "high" && fashion.budget === "mid") v *= 0.6;
    // 20대 초중반에게 코트는 기본값이 아니다 (미니멀·페미닌 취향이면 하나쯤)
    if (b.age < 25 && /coat/.test(t.en) && !/padded|duffle/.test(t.en)) v *= ["미니멀", "페미닌", "클래식"].includes(fashion.primary) ? 0.6 : 0.15;
    return v;
  };
  const need: Record<string, number> = { top: 7, bottom: 5, outer: 3, shoes: 3, hat: 1, bag: 2, accessory: 3 };
  if (athletic) {
    need.top += 1;
    need.bottom += 1;
  }
  const items: WardrobeItem[] = [];
  const used = new Set<string>();
  for (const [cat, n] of Object.entries(need)) {
    const pool = CATALOG.filter((t) => t.c === cat && ok(t));
    for (let i = 0; i < n && pool.length; i++) {
      const t = pickW(r, pool.map((p) => [p, score(p)] as [ItemTemplate, number]));
      pool.splice(pool.indexOf(t), 1);
      if (used.has(t.en)) continue;
      used.add(t.en);
      // 팔레트에 있는 색을 우선
      const pal = t.colors.filter((c) => fashion.palette.includes(c));
      const color = pal.length && r() < 0.65 ? pick(r, pal) : pick(r, t.colors);
      items.push({
        id: `${cat}-${items.length + 1}`,
        category: t.c,
        name: t.en.replace("{c}", color),
        nameKo: t.ko.replace("{c}", COLOR_KO[color] ?? color),
        color,
        material: t.mat,
        seasons: t.seasons ?? ["spring", "summer", "fall", "winter"],
        occasions: t.occ,
        priceTier: t.tier,
        preference: Math.max(1, Math.min(5, Math.round(1 + score(t) * 0.8 + r()))),
        warmth: t.w,
      });
    }
  }
  // 겨울 아우터가 하나도 없으면 숏패딩을 넣는다 (12월 서울)
  if (!items.some((i) => i.category === "outer" && i.warmth >= 3)) {
    items.push({ id: `outer-${items.length + 1}`, category: "outer", name: "black short puffer jacket", nameKo: "검정 숏패딩", color: "black", material: "nylon down", seasons: ["winter"], occasions: ["campus", "casual", "night"], priceTier: "mid", preference: 4, warmth: 3 });
  }
  return items;
}

/* ───────── 촬영 성향 ───────── */

export function generatePhotography(b: LookBasics, fashion: FashionProfile, seed: string): PhotographyProfile {
  const r = rng(`photo:${seed}`);
  const s = signalsOf(b);
  const F = gk(b) === "F";
  const sns = clamp((b.age <= 24 ? 70 : b.age <= 29 ? 60 : 45) + s.outgoing * 10 - s.shy * 12 - s.calm * 6 + fashion.interest * 0.2 - 10 + (r() * 20 - 10), 5, 98);
  const fi = fashion.interest;
  const mirror = Math.round(clamp(fi * 0.6 + (F ? 15 : 0) + r() * 20 - 5, 5, 95));
  const topDown = Math.round(clamp(fi * 0.5 + (b.age < 27 ? 15 : 0) + (F ? 5 : -5) + r() * 20 - 5, 3, 95));
  const fullBody = Math.round(clamp(fi * 0.45 + athleticOf(s) * 15 + r() * 20, 3, 95));
  const faceExposure = pickW<PhotographyProfile["faceExposure"]>(r, [
    ["full", 30 + s.outgoing * 30 + (s.gymJob ? 10 : 0)],
    ["partial", 40 + (F ? 15 : 0) + s.shy * 10 + fi * 0.2],
    ["hidden", 10 + s.shy * 25 + s.calm * 10 + (sns < 40 ? 20 : 0)],
  ]);
  const freq = (v: number): Freq => (v >= 78 ? "daily" : v >= 58 ? "few_days" : v >= 35 ? "weekly" : "rare");
  const subjects: string[] = [];
  const hob = [b.job, ...(b.hobbies ?? [])].join(" ");
  if (/맛집|디저트|국밥|요리|도시락|닭가슴살|빵|편의점/.test(hob)) subjects.push("food");
  if (s.pets) subjects.push("pets");
  if (s.outdoor) subjects.push("scenery and sky");
  if (s.cafeJob || /카페|커피/.test(hob)) subjects.push("coffee and cafe tables");
  if (s.music) subjects.push("instruments and records");
  if (s.books) subjects.push("books and desk");
  if (s.gamer) subjects.push("game screen and keyboard");
  if (/축구|농구/.test(hob)) subjects.push("matches on screen and courts");
  if (/그림|웹툰|드로잉/.test(hob)) subjects.push("sketchbook and tablet drawings");
  if (s.fashion) subjects.push("shopping bags and outfits");
  if (s.gymJob || s.strength) subjects.push("gym equipment");
  if (sns < 40) subjects.push("food", "scenery and sky");
  const profileW: [ProfilePicType, number][] = [
    ["mirror_partial", 8 + mirror * 0.25 + (faceExposure !== "full" ? 10 : 0)],
    ["natural_selfie", 10 + (faceExposure === "full" ? 25 : 5) + s.outgoing * 8],
    ["cafe", 8 + (s.cafeJob ? 15 : 0)],
    ["night_flash", 4 + (b.age <= 27 ? 6 : 0) + (["스트릿", "Y2K"].includes(fashion.primary) ? 8 : 0)],
    ["side_profile", 6 + s.calm * 8],
    ["cap", 4 + (faceExposure === "hidden" ? 10 : 0) + (["스트릿", "스포티"].includes(fashion.primary) ? 6 : 0)],
    ["friend_taken", 6 + s.outgoing * 6 + athleticOf(s) * 10],
    ["travel", 4 + s.outdoor * 8],
    ["mood_no_face", 3 + (faceExposure === "hidden" ? 18 : 0) + (sns < 40 ? 10 : 0)],
  ];
  const expressionsF = ["soft closed-mouth smile", "neutral pout", "deadpan with slightly parted lips", "half-smile looking away", "laughing with eyes crinkled", "sleepy blank look"];
  const expressionsM = ["deadpan", "slight smirk", "squinting grin", "neutral looking away", "laughing mid-word", "tired blank look"];
  const angles = pickN(
    r,
    F
      ? ["slightly above eye level with chin a little down", "three-quarter angle favoring the left side", "straight-on close crop", "frame tilted about 10 degrees", "low angle from chest height while walking"]
      : ["straight-on at eye level", "arm's-length from slightly below", "side profile looking away", "frame tilted about 10 degrees", "close crop cutting the top of the head"],
    2,
  );
  return {
    phone: "recent generic smartphone with a multi-lens rear camera, plain clear or matte case, no visible brand logo",
    frontCamera: Math.round(clamp(35 + (faceExposure === "full" ? 25 : 0) + s.outgoing * 10 + r() * 20, 5, 95)),
    mirrorSelfie: mirror,
    topDown,
    fullBody,
    faceExposure,
    editing: sns >= 70 ? pick(r, ["light", "moderate"] as const) : sns >= 40 ? "light" : "none",
    flash: sns < 40 ? "never" : ["스트릿", "Y2K"].includes(fashion.primary) ? "often" : r() < 0.6 ? "night" : "never",
    angles,
    colorTone: (
      { 빈티지: "faded", 아메카지: "faded", 미니멀: "neutral", 모던: "cool", 걸리시: "bright", 페미닌: "warm", 스트릿: "cool", Y2K: "bright" } as Partial<Record<FashionStyle, PhotographyProfile["colorTone"]>>
    )[fashion.primary] ?? pick(r, ["warm", "neutral", "cool"] as const),
    postFreq: { photo: freq(sns + 10), story: freq(sns), feed: freq(sns - 25) },
    expressions: pickN(r, F ? expressionsF : expressionsM, 3),
    tidiness: s.tidy ? "tidy" : s.messy ? "messy" : "normal",
    textOverlay: sns >= 72 ? "sometimes" : "none",
    profilePic: pickW(r, profileW),
    subjects: [...new Set(subjects)].slice(0, 5),
    notes: `SNS 활동 ${Math.round(sns)}/100. ${mirror >= 55 ? "거울 셀카를 자주 찍고" : "거울 셀카는 가끔이고"}, ${topDown >= 55 ? "위에서 찍는 OOTD도 즐겨 올린다." : "OOTD는 드물게 올린다."} 얼굴은 ${faceExposure === "full" ? "잘 보여 주는 편" : faceExposure === "partial" ? "반쯤 가리는 편" : "거의 안 보여 주는 편"}.`,
  };
}

/* ───────── 전체 ───────── */

/** 기본 캐릭터별 고정 화풍 */
export const BUILTIN_ART_STYLE: Record<string, ArtStyle> = {
  "yoon-sohee": "korean_webtoon",
  "kang-yerin": "sns_illust",
  "lee-doyoon": "korean_webtoon",
};

export function chooseArtStyle(seed: string): ArtStyle {
  const r = rng(`art:${seed}`);
  return pickW(r, [
    ["korean_webtoon", 30],
    ["sns_illust", 20],
    ["casual_illust", 15],
    ["japanese_anime", 15],
    ["semi_realistic", 12],
    ["game_illust", 8],
  ] as [ArtStyle, number][]);
}

/**
 * 외형을 만든다. base가 있으면 parts에 든 부분만 새로 만들고 잠근 부분은 그대로 둔다.
 * 패션을 다시 만들면 옷장도 같이 바뀐다.
 */
export function generateLook(
  b: LookBasics,
  opts: { seed: string; base?: Look | null; parts?: LookPart[] | "all"; overrides?: Partial<Body>; artStyle?: ArtStyle },
): { look: Look; fixes: string[] } {
  const base = opts.base ?? null;
  const want = (p: LookPart) => !base || ((opts.parts === "all" || opts.parts?.includes(p)) && !base.locks?.[p]);
  const seed = opts.seed;
  const fixes: string[] = [];
  let body = base?.body;
  if (want("body") || !body) {
    const g = generateBody(b, seed, opts.overrides);
    body = g.body;
    fixes.push(...g.fixes);
  }
  const face = want("face") || !base?.face ? generateFace(b, seed) : base.face;
  let fashion = want("fashion") || !base?.fashion ? generateFashion(b, seed) : base.fashion;
  // 화장 계열은 얼굴상·분위기를 보고 정한다 (패션을 만들 때는 아직 얼굴을 모른다)
  if (fashion.makeup === "__PRESET__") fashion = { ...fashion, makeup: MAKEUP_PRESETS[pickMakeupPreset(face, seed)] };
  const wardrobe = want("fashion") || !base?.wardrobe?.length ? generateWardrobe(b, fashion, seed) : base.wardrobe;
  const hair = want("hair") || !base?.hair ? generateHair(b, seed, fashion.interest) : base.hair;
  const photography = want("photography") || !base?.photography ? generatePhotography(b, fashion, seed) : base.photography;
  const renderStyle = "realistic" as "realistic" | "anime"; // 2D 초상화는 쓰지 않는다
  const look: Look = {
    version: 1,
    seed,
    renderStyle,
    artStyle: renderStyle === "anime" ? (opts.artStyle ?? base?.artStyle ?? chooseArtStyle(seed)) : undefined,
    body,
    face,
    hair,
    fashion,
    wardrobe,
    photography,
    locks: base?.locks ?? {},
    identity: base?.identity ?? {},
    events: base?.events ?? [],
    updatedAt: new Date().toISOString(),
  };
  return { look, fixes };
}

/** 사용자가 고친 외형을 검사·보정하고 묘사를 다시 계산한다 */
export function normalizeLook(look: Look, b: Pick<LookBasics, "age" | "gender" | "imageStyle">): { look: Look; fixes: string[] } {
  const { body, fixes } = validateBody(look.body, b);
  const fashion = { ...look.fashion };
  if (b.age < 25 && fashion.primary === "오피스룩") {
    fashion.primary = "캐주얼";
    fixes.push("25세 미만은 오피스룩을 주 스타일로 두지 않아요. 주 스타일을 캐주얼로 바꿨어요.");
  }
  if (b.gender === "남성" && (fashion.primary === "걸리시" || fashion.primary === "페미닌")) fashion.primary = "캐주얼";
  if (fashion.secondary === fashion.primary) fashion.secondary = fashion.primary === "캐주얼" ? "미니멀" : "캐주얼";
  fashion.interest = Math.round(clamp(Number(fashion.interest) || 50, 0, 100));
  const renderStyle = "realistic" as "realistic" | "anime"; // 2D 초상화는 쓰지 않는다
  // 실사↔2D는 저장된 imageStyle을 따르며 저절로 바뀌지 않는다
  const artStyle = renderStyle === "anime" ? (look.artStyle && ART_STYLES.includes(look.artStyle) ? look.artStyle : chooseArtStyle(look.seed)) : undefined;
  return {
    look: upgradeMakeup(
      {
        ...look,
        renderStyle,
        artStyle,
        body,
        face: normalizeFace(look.face, b),
        hair: normalizeHair(look.hair),
        fashion,
        updatedAt: new Date().toISOString(),
      },
      b,
    ),
    fixes,
  };
}

/** 머리를 자르거나 염색하거나 살이 빠지는 등, 이벤트로만 외형이 바뀐다 */
export type AppearanceChange =
  | { kind: "haircut"; length: Hair["length"]; bangs?: Hair["bangs"]; note?: string }
  | { kind: "dye"; color: Hair["color"]; note?: string }
  | { kind: "perm"; texture: Hair["texture"]; note?: string }
  | { kind: "weight"; deltaKg: number; note?: string }
  | { kind: "training"; muscleDelta: number; note?: string };

export function applyAppearanceChange(look: Look, change: AppearanceChange, b: Pick<LookBasics, "age" | "gender">, at = new Date().toISOString()): Look {
  let hair = { ...look.hair };
  let body = { ...look.body };
  let note = change.note ?? "";
  switch (change.kind) {
    case "haircut":
      hair = { ...hair, length: change.length, bangs: change.bangs ?? hair.bangs, usualStyle: `${change.length} length cut${change.bangs ? ` with ${change.bangs} bangs` : ""}` };
      note ||= `머리를 ${change.length} 길이로 잘랐다`;
      break;
    case "dye":
      hair = { ...hair, color: change.color, dyed: !/natural/.test(change.color) };
      note ||= `머리를 ${change.color}로 염색했다`;
      break;
    case "perm":
      hair = { ...hair, texture: change.texture };
      note ||= `${change.texture} 펌을 했다`;
      break;
    case "weight":
      body = { ...body, weightKg: body.weightKg + change.deltaKg, waistCm: body.waistCm + change.deltaKg * 0.9, hipCm: body.hipCm + change.deltaKg * 0.6, thighCm: body.thighCm + change.deltaKg * 0.4 };
      note ||= `몸무게가 ${change.deltaKg > 0 ? "늘었다" : "줄었다"} (${change.deltaKg}kg)`;
      break;
    case "training":
      body = { ...body, muscleLevel: body.muscleLevel + change.muscleDelta };
      note ||= `운동으로 근육량이 ${change.muscleDelta > 0 ? "늘었다" : "줄었다"}`;
      break;
  }
  const v = validateBody(body, b);
  return {
    ...look,
    body: v.body,
    hair: normalizeHair(hair),
    events: [...look.events, { at, kind: change.kind, note }].slice(-30),
    updatedAt: at,
  };
}
