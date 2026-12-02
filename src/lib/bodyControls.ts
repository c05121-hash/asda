// 신체를 cm 대신 '키·몸무게 + 몸매(나쁨~좋음) + 세부 단계(좁음·중간·넓음) + 속옷 사이즈(75B)'로 정한다.
// 사람이 고르는 값(조작값)에서 둘레·비율(cm)을 계산하고, 이미지 묘사는 validateBody가 다시 만든다.
// 순수 함수만 있으므로 서버·클라이언트 어디서나 쓸 수 있다.

import type { Gender } from "./compat";
import { BMI_RANGE, generateLook, MAKEUP_PRESETS, MUSCLE_RANGE, normalizeFace, overrideHair, pickMakeupPreset, SHAPE_ADJ, validateBody } from "./lookGen";
import { BODY_DIMS, BODY_TYPES, CUP_DIFF, CUPS, UNDERBUSTS, type Body, type BodyDim, type BodyLevel, type BodyType, type Cup, type Face, type Hair, type Look, type LookBasics } from "./lookTypes";

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const isF = (g: Gender | undefined) => g !== "남성";
export const bmiOf = (b: Pick<Body, "heightCm" | "weightKg">) => b.weightKg / (b.heightCm / 100) ** 2;

/** 한 단계(좁음→중간→넓음)가 바꾸는 양: 둘레는 cm, 다리는 키 대비 비율 */
const STEP: Record<BodyDim, { F: number; M: number }> = {
  shoulder: { F: 1.8, M: 2.2 },
  chest: { F: 3.5, M: 3.5 },
  waist: { F: 3.5, M: 4 },
  hip: { F: 3.5, M: 3 },
  thigh: { F: 2.5, M: 2.5 },
  calf: { F: 1.5, M: 1.5 },
  leg: { F: 0.012, M: 0.012 },
};
const LV_N: Record<BodyLevel, number> = { low: -1, mid: 0, high: 1 };

export type BodyControls = {
  figure: number;
  levels: Record<BodyDim, BodyLevel>;
  underbustCm: number;
  cup: Cup;
};

/** 이 키·몸무게(BMI)에 어울리는 체형 목록 */
export function bodyTypesFor(bmi: number, gender: Gender | undefined): BodyType[] {
  const g = isF(gender) ? "F" : "M";
  return BODY_TYPES.filter((t) => {
    if (g === "M" && t === "볼륨감") return false;
    const [lo, hi] = BMI_RANGE[t][g];
    return bmi >= lo - 0.6 && bmi <= hi + 0.6;
  });
}

/** 지금 체형이 BMI에 맞으면 그대로, 아니면 가장 가까운 무난한 체형 */
export function pickBodyType(bmi: number, gender: Gender | undefined, current?: BodyType, athletic = false): BodyType {
  const ok = bodyTypesFor(bmi, gender);
  if (current && ok.includes(current)) return current;
  const g = isF(gender) ? "F" : "M";
  // 어깨·가슴이 넓고 몸매가 좋으면 같은 BMI라도 '통통'보다 운동한 몸으로 본다
  const fit = (["근육질", "운동형", "탄탄"] as BodyType[]).filter((t) => ok.includes(t));
  if (athletic && fit.length) return fit[0];
  const plain = (["마른", "슬림", "평균", "통통"] as BodyType[]).filter((t) => ok.includes(t));
  const pool = plain.length ? plain : ok;
  if (!pool.length) return bmi < 19 ? "마른" : "통통";
  const center = (t: BodyType) => (BMI_RANGE[t][g][0] + BMI_RANGE[t][g][1]) / 2;
  return pool.reduce((a, t) => (Math.abs(center(t) - bmi) < Math.abs(center(a) - bmi) ? t : a));
}

/** 키·몸무게·체형·몸매에서 나오는 '중간' 값 (단계가 중간일 때의 둘레) */
function centers(b: Body, F: boolean, figure: number): Record<BodyDim, number> {
  const h = b.heightCm;
  const dB = bmiOf(b) - (F ? 20 : 22);
  const frameN = { small: -1, medium: 0, large: 1 }[b.frameType] ?? 0;
  const adj = SHAPE_ADJ[b.bodyType] ?? {};
  const m = b.muscleLevel;
  const f = (figure - 50) / 50; // -1(나쁨) ~ 1(좋음)
  return {
    shoulder: (F ? 0.226 : 0.236) * h + frameN * (F ? 1.2 : 1.5) + (m - 40) * 0.02 + (adj.shoulder ?? 0) + (F ? 0 : f * 1.5),
    chest: (F ? 0.505 : 0.535) * h + dB * (F ? 2.2 : 2.4) + frameN * 1.5 + (F ? 0 : (m - 40) * 0.08) + (adj.chest ?? 0) + (F ? 0 : f * 2),
    waist: (F ? 0.405 : 0.44) * h + dB * (F ? 2.6 : 2.8) - (m - 40) * 0.04 + (adj.waist ?? 0) - f * (F ? 3.5 : 2.5),
    hip: (F ? 0.553 : 0.535) * h + dB * (F ? 2.2 : 2.0) + frameN * 1.0 + (adj.hip ?? 0) + (F ? f * 2 : 0),
    thigh: (F ? 0.305 : 0.31) * h + dB * 1.8 + (m - 40) * 0.04 + (adj.thigh ?? 0),
    calf: (F ? 0.2 : 0.21) * h + dB * 0.9 + (m - 40) * 0.02 + (adj.calf ?? 0),
    leg: (F ? 0.47 : 0.475) + f * 0.01,
  };
}

const actual = (b: Body, d: BodyDim) =>
  ({ shoulder: b.shoulderWidthCm, chest: b.chestCm, waist: b.waistCm, hip: b.hipCm, thigh: b.thighCm, calf: b.calfCm, leg: b.legRatio })[d];

/** 저장된 값에서 조작값을 읽는다. 없던 값은 지금 수치에서 짐작한다 (예전에 만든 캐릭터) */
export function controlsOf(b: Body, gender: Gender | undefined): BodyControls {
  const F = isF(gender);
  const figure = Math.round(clamp(b.figure ?? ((b.headToBody - 6.9) / 0.9) * 100, 0, 100));
  const c = centers(b, F, figure);
  const levels = Object.fromEntries(
    BODY_DIMS.map((d) => {
      if (b.levels?.[d]) return [d, b.levels[d]];
      const diff = (actual(b, d) - c[d]) / STEP[d][F ? "F" : "M"];
      return [d, diff < -0.5 ? "low" : diff > 0.5 ? "high" : "mid"];
    }),
  ) as Record<BodyDim, BodyLevel>;
  const guessUnder = 0.43 * b.heightCm + (bmiOf(b) - 20) * 1.6;
  const underbustCm = b.underbustCm ?? UNDERBUSTS.reduce((a, u) => (Math.abs(u - guessUnder) < Math.abs(a - guessUnder) ? u : a), 75 as number);
  const cup = b.cup ?? CUPS.reduce((a, k) => (Math.abs(CUP_DIFF[k] - (b.chestCm - underbustCm)) < Math.abs(CUP_DIFF[a] - (b.chestCm - underbustCm)) ? k : a), "B" as Cup);
  return { figure, levels, underbustCm, cup };
}

/**
 * 조작값(키·몸무게·몸매·단계·속옷 사이즈)을 바꾼 뒤 둘레·비율을 다시 계산한다.
 * 체형이 새 BMI와 맞지 않으면 맞는 체형으로 바꾼다 (사용자가 넣은 몸무게를 고치지 않으려고).
 */
export function applyBodyControls(
  body: Body,
  patch: Partial<Pick<Body, "heightCm" | "weightKg" | "bodyType" | "frameType" | "fatDistribution">> & Partial<Omit<BodyControls, "levels">> & { levels?: Partial<Record<BodyDim, BodyLevel>> },
  who: { gender: Gender | undefined; age: number },
): { body: Body; fixes: string[] } {
  const F = isF(who.gender);
  const prev = controlsOf(body, who.gender);
  const x: Body = { ...body };
  if (patch.heightCm != null) x.heightCm = patch.heightCm;
  if (patch.weightKg != null) x.weightKg = patch.weightKg;
  if (patch.frameType) x.frameType = patch.frameType;
  if (patch.fatDistribution) x.fatDistribution = patch.fatDistribution;
  const bmi = bmiOf(x);
  x.bodyType = pickBodyType(bmi, who.gender, patch.bodyType ?? x.bodyType);
  const [mLo, mHi] = MUSCLE_RANGE[x.bodyType];
  if (x.muscleLevel < mLo || x.muscleLevel > mHi) x.muscleLevel = Math.round((mLo + mHi) / 2);

  const figure = Math.round(clamp(patch.figure ?? prev.figure, 0, 100));
  const levels = { ...prev.levels, ...patch.levels };
  const c = centers(x, F, figure);
  const at = (d: BodyDim) => c[d] + LV_N[levels[d]] * STEP[d][F ? "F" : "M"];
  x.figure = figure;
  x.levels = levels;
  x.shoulderWidthCm = at("shoulder");
  x.waistCm = at("waist");
  x.hipCm = at("hip");
  x.thighCm = at("thigh");
  x.calfCm = at("calf");
  x.legRatio = at("leg");
  x.headToBody = 6.9 + (figure / 100) * 0.9;
  if (F) {
    x.underbustCm = patch.underbustCm ?? prev.underbustCm;
    x.cup = patch.cup ?? prev.cup;
    x.chestCm = x.underbustCm + CUP_DIFF[x.cup];
  } else {
    x.chestCm = at("chest");
    delete x.underbustCm;
    delete x.cup;
  }
  return validateBody(x, { gender: who.gender ?? "여성", age: who.age });
}

/** AI 세팅이 정한 외모(키·몸무게·몸매·단계·속옷 사이즈·머리)로 외형 전체를 만든다 */
export function lookFromAppearance(
  basics: LookBasics,
  a: { heightCm: number; weightKg: number; figure: number; levels: Partial<Record<BodyDim, BodyLevel>>; underbustCm?: number; cup?: Cup; hair: Partial<Pick<Hair, "length" | "color" | "bangs" | "texture">>; face?: Partial<Face> },
  seed: string,
): Look {
  const broad = a.levels.shoulder === "high" || (basics.gender === "남성" && a.levels.chest === "high");
  const bodyType = pickBodyType(a.weightKg / (a.heightCm / 100) ** 2, basics.gender, undefined, broad && a.figure >= 60);
  const { look } = generateLook(basics, { seed, overrides: { heightCm: a.heightCm, weightKg: a.weightKg, bodyType } });
  const { body } = applyBodyControls(look.body, { figure: a.figure, levels: a.levels, underbustCm: a.underbustCm, cup: a.cup }, { gender: basics.gender, age: basics.age });
  // 얼굴: 서술에서 정한 값만 덮어쓰고(외모 수준 기준 얼굴로 바뀌지 않게) 묘사를 다시 만든다
  const facePatch = Object.fromEntries(Object.entries(a.face ?? {}).filter(([, v]) => v !== undefined && v !== "")) as Partial<Face>;
  const face = normalizeFace({ ...look.face, ...facePatch }, { ...basics, looks: facePatch.appeal ?? basics.looks });
  // 화장 계열은 서술로 정한 얼굴상·분위기를 보고 다시 고른다 (자동 생성 얼굴로 고른 계열이 남지 않게)
  const presets = Object.values(MAKEUP_PRESETS) as string[];
  const fashion = presets.includes(look.fashion.makeup) ? { ...look.fashion, makeup: MAKEUP_PRESETS[pickMakeupPreset(face, look.seed)] } : look.fashion;
  return { ...look, body, face, fashion, hair: overrideHair(look.hair, a.hair, basics) };
}

/** 화면에 보여 줄 몸매 단어 */
export function figureWord(v: number) {
  return v < 20 ? "나쁨" : v < 40 ? "조금 아쉬움" : v < 60 ? "보통" : v < 80 ? "좋음" : "아주 좋음";
}
