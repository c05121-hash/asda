// 캐릭터 외형(Look) 데이터 모델. 캐릭터를 만들 때 한 번 정하고 저장하며, 이미지마다 다시 뽑지 않는다.
// 숫자(cm·kg)와 함께 이미지 모델이 읽을 영어 시각 묘사를 같이 저장한다 (모델은 cm 값을 그대로 재현하지 못한다).
// 이 파일은 클라이언트 컴포넌트에서도 쓰므로 서버 전용 코드를 넣지 않는다.

import type { FaceType, Gender } from "./compat";

/* ───────── 체형 ───────── */

export const BODY_TYPES = ["마른", "슬림", "평균", "탄탄", "운동형", "근육질", "볼륨감", "통통", "어깨 넓은", "하체 발달", "상체 발달", "복합"] as const;
export type BodyType = (typeof BODY_TYPES)[number];

export const FRAME_TYPES = ["small", "medium", "large"] as const;
export type FrameType = (typeof FRAME_TYPES)[number];
export const FRAME_LABEL: Record<FrameType, string> = { small: "작은 골격", medium: "보통 골격", large: "큰 골격" };

export const NECK_LENGTHS = ["short", "average", "long"] as const;
export const FAT_DISTRIBUTIONS = ["even", "lower", "belly", "upper"] as const;
export const HAND_SIZES = ["small", "medium", "large"] as const;
export const SILHOUETTES = ["I", "H", "X", "A", "V", "O"] as const;
export const SILHOUETTE_LABEL: Record<(typeof SILHOUETTES)[number], string> = {
  I: "I자 (가늘고 곧은)",
  H: "H자 (허리 굴곡 적은)",
  X: "X자 (허리 들어간)",
  A: "A자 (하체 쪽이 넓은)",
  V: "V자 (어깨 넓은)",
  O: "O자 (배 쪽이 둥근)",
};

export type Body = {
  heightCm: number;
  weightKg: number;
  bodyType: BodyType;
  frameType: FrameType;
  /** 어깨 너비 (견봉 사이) */
  shoulderWidthCm: number;
  chestCm: number;
  waistCm: number;
  hipCm: number;
  armLengthCm: number;
  /** 다리 길이 ÷ 키 (보통 0.45~0.49) */
  legRatio: number;
  /** 상체 ÷ 하체 (보통 1.0~1.2) */
  upperLowerRatio: number;
  /** 몇 등신인지 (보통 6.8~7.8) */
  headToBody: number;
  neckLength: (typeof NECK_LENGTHS)[number];
  /** 근육량 0~100 */
  muscleLevel: number;
  fatDistribution: (typeof FAT_DISTRIBUTIONS)[number];
  thighCm: number;
  calfCm: number;
  handSize: (typeof HAND_SIZES)[number];
  silhouette: (typeof SILHOUETTES)[number];
  /** 몸매 0(나쁨)~100(좋음). 편집 화면의 드래그 값으로, 다리 비율·등신·허리 굴곡에 반영한다 */
  figure?: number;
  /** 세부 설정 (좁음·중간·넓음 등). 키·몸무게 기준 평균에서 얼마나 벗어나는지 */
  levels?: Partial<Record<BodyDim, BodyLevel>>;
  /** 밑가슴둘레 (여성, 속옷 사이즈의 숫자: 65~100) */
  underbustCm?: number;
  /** 컵 (여성, AA~H). 가슴둘레 = 밑가슴둘레 + 컵 차이 */
  cup?: Cup;
  /** 이미지 모델용 영어 묘사 (서버가 수치에서 다시 계산) */
  description: string;
};

/** 세부 설정 단계: 평균보다 작음·평균·평균보다 큼 */
export const BODY_LEVELS = ["low", "mid", "high"] as const;
export type BodyLevel = (typeof BODY_LEVELS)[number];
/** 단계로 고르는 신체 부위 (가슴은 남성만, 여성은 컵 사이즈로 고른다) */
export const BODY_DIMS = ["shoulder", "chest", "waist", "hip", "thigh", "calf", "leg"] as const;

/**
 * 체형 수치의 허용 범위 — 한 곳에서만 정한다.
 * 자동 생성·자동 보정(validateBody)·입력 칸(BodyEditor)·서버 검증(lookSchema)이 모두 이 값을 쓴다
 * (예전엔 보정 결과가 검증 범위를 벗어나 "Too small: expected number to be >=50" 오류가 났다).
 */
export const BODY_LIMITS = {
  heightCm: [140, 210],
  weightKg: [35, 160],
  shoulderWidthCm: [28, 60],
  chestCm: [60, 140],
  waistCm: [50, 130],
  hipCm: [70, 140],
  armLengthCm: [55, 95],
  legRatio: [0.4, 0.55],
  upperLowerRatio: [0.8, 1.5],
  headToBody: [6, 8.5],
  muscleLevel: [0, 100],
  thighCm: [35, 85],
  calfCm: [25, 55],
  figure: [0, 100],
  underbustCm: [60, 110],
} as const satisfies Record<string, readonly [number, number]>;
export type BodyLimitKey = keyof typeof BODY_LIMITS;
export const BODY_LIMIT_LABEL: Record<BodyLimitKey, string> = {
  heightCm: "키(cm)",
  weightKg: "몸무게(kg)",
  shoulderWidthCm: "어깨너비(cm)",
  chestCm: "가슴둘레(cm)",
  waistCm: "허리둘레(cm)",
  hipCm: "엉덩이둘레(cm)",
  armLengthCm: "팔 길이(cm)",
  legRatio: "다리 비율",
  upperLowerRatio: "상하체 비율",
  headToBody: "등신",
  muscleLevel: "근육량",
  thighCm: "허벅지둘레(cm)",
  calfCm: "종아리둘레(cm)",
  figure: "몸매",
  underbustCm: "밑가슴둘레(cm)",
};

/** 범위 밖 수치를 범위 안으로 (자동 보정의 마지막 단계) */
export function clampBodyLimits<T extends Partial<Record<BodyLimitKey, number | undefined>>>(b: T): T {
  const out = { ...b };
  for (const k of Object.keys(BODY_LIMITS) as BodyLimitKey[]) {
    const v = out[k];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    const [lo, hi] = BODY_LIMITS[k];
    (out as Record<string, number>)[k] = Math.min(hi, Math.max(lo, v));
  }
  return out;
}
export type BodyDim = (typeof BODY_DIMS)[number];
export const BODY_DIM_LABEL: Record<BodyDim, { name: string; levels: [string, string, string] }> = {
  shoulder: { name: "어깨", levels: ["좁음", "중간", "넓음"] },
  chest: { name: "가슴", levels: ["좁음", "중간", "넓음"] },
  waist: { name: "허리", levels: ["가늚", "중간", "굵음"] },
  hip: { name: "골반·엉덩이", levels: ["좁음", "중간", "넓음"] },
  thigh: { name: "허벅지", levels: ["얇음", "중간", "굵음"] },
  calf: { name: "종아리", levels: ["얇음", "중간", "굵음"] },
  leg: { name: "다리 길이", levels: ["짧음", "중간", "긺"] },
};

/** 속옷 사이즈 (한국식 표기: 75B = 밑가슴 75cm, 컵 B) */
export const UNDERBUSTS = [65, 70, 75, 80, 85, 90, 95, 100] as const;
export const CUPS = ["AA", "A", "B", "C", "D", "E", "F", "G", "H"] as const;
export type Cup = (typeof CUPS)[number];
/** 컵별 가슴둘레 − 밑가슴둘레 (cm) */
export const CUP_DIFF: Record<Cup, number> = { AA: 7.5, A: 10, B: 12.5, C: 15, D: 17.5, E: 20, F: 22.5, G: 25, H: 27.5 };

/* ───────── 얼굴 ───────── */

export const FACE_SHAPES = ["oval", "round", "oblong", "square", "heart", "diamond"] as const;
export const LEVEL3 = ["low", "medium", "high"] as const;
export const SIZE3 = ["small", "medium", "large"] as const;
export const EYE_SPACINGS = ["close", "average", "wide"] as const;
export const EYE_TILTS = ["down", "neutral", "up"] as const;
export const EYE_SHAPES = ["almond", "round", "narrow", "droopy", "upturned"] as const;
export const EYELIDS = ["monolid", "inner double", "double", "hooded"] as const;
export const BROW_SHAPES = ["straight", "soft arch", "arched", "angled"] as const;
export const THICKNESS3 = ["thin", "medium", "thick"] as const;
export const LENGTH3 = ["short", "medium", "long"] as const;
export const NOSE_TIPS = ["rounded", "button", "pointed", "slightly bulbous"] as const;
export const JAWLINES = ["soft", "rounded", "defined", "angular", "v-line"] as const;
export const SKIN_TONES = ["fair cool", "fair neutral", "light warm", "medium warm", "tan", "deep tan"] as const;
export const SKIN_TEXTURES = ["clear with visible pores", "slightly oily t-zone", "dry patches", "a few faint acne marks", "light freckling", "clear, smooth with a natural glow", "slightly uneven tone with visible pores"] as const;
/** 얼굴(머리) 크기: 몸에 비해 얼굴이 얼마나 큰지. 작음 = 소두 */
export const FACE_SIZES = ["small", "medium", "large"] as const;
export type FaceSize = (typeof FACE_SIZES)[number];
export const FACE_SIZE_LABEL: Record<FaceSize, string> = { small: "작음 (소두)", medium: "보통", large: "큼" };
export const EXPRESSIONS = ["calm neutral", "slight closed-mouth smile", "bright open smile", "subtle pout", "sleepy relaxed", "cool deadpan"] as const;

export type Face = {
  shape: (typeof FACE_SHAPES)[number];
  /** 얼굴 길이 ÷ 너비 (1.2~1.55) */
  ratio: number;
  foreheadWidth: (typeof SIZE3)[number];
  foreheadHeight: (typeof LEVEL3)[number];
  eyeSize: (typeof SIZE3)[number];
  eyeSpacing: (typeof EYE_SPACINGS)[number];
  eyeTilt: (typeof EYE_TILTS)[number];
  eyeShape: (typeof EYE_SHAPES)[number];
  eyelid: (typeof EYELIDS)[number];
  browShape: (typeof BROW_SHAPES)[number];
  browThickness: (typeof THICKNESS3)[number];
  noseLength: (typeof LENGTH3)[number];
  noseHeight: (typeof LEVEL3)[number];
  noseTip: (typeof NOSE_TIPS)[number];
  lipThickness: (typeof THICKNESS3)[number];
  lipWidth: (typeof SIZE3)[number];
  philtrum: (typeof LENGTH3)[number];
  jawline: (typeof JAWLINES)[number];
  chinLength: (typeof LENGTH3)[number];
  cheekbones: (typeof LEVEL3)[number];
  cheekVolume: (typeof LEVEL3)[number];
  skinTone: (typeof SKIN_TONES)[number];
  skinTexture: (typeof SKIN_TEXTURES)[number];
  /** 점·주근깨 같은 고정 특징 (영어) */
  marks: string[];
  /** 자연스러운 비대칭 (영어) */
  asymmetry: string;
  defaultExpression: (typeof EXPRESSIONS)[number];
  /** 전체 인상 (한국어) */
  impression: string;
  /** 얼굴상 */
  faceType: FaceType;
  /** 외모 수준 0~100 (만들 때 정해 둔다. 플레이어 수준에 맞춘 캐릭터는 낮을 수도 있다) */
  appeal?: number;
  /** 얼굴(머리) 크기. 없으면 여성은 small, 남성은 medium */
  size?: FaceSize;
  /** 원하는 분위기 (자유 문장, 예: "차갑고 도도한 도시적 분위기"). 모든 사진에 반영한다 */
  vibe?: string;
  description: string;
};

/* ───────── 머리 ───────── */

export const HAIR_LENGTHS = ["buzz", "very short", "short", "ear", "chin", "shoulder", "collarbone", "chest", "waist"] as const;
export const HAIR_COLORS = ["natural black", "soft black", "dark brown", "ash brown", "milk brown", "chocolate brown", "ash gray", "dark blonde"] as const;
export const BANGS = ["none", "see-through", "full", "side-swept", "curtain", "comma"] as const;
export const PARTINGS = ["center", "side", "none", "6:4"] as const;
export const HAIR_TEXTURES = ["straight", "slight wave", "wavy", "curly", "c-curl perm", "down perm"] as const;

export type Hair = {
  length: (typeof HAIR_LENGTHS)[number];
  color: (typeof HAIR_COLORS)[number];
  dyed: boolean;
  bangs: (typeof BANGS)[number];
  parting: (typeof PARTINGS)[number];
  thickness: (typeof THICKNESS3)[number];
  volume: (typeof LEVEL3)[number];
  texture: (typeof HAIR_TEXTURES)[number];
  /** 평소 스타일 (영어) */
  usualStyle: string;
  /** 상황별 스타일 (영어) */
  situational: { workout: string; home: string; date: string; work: string };
  description: string;
};

/* ───────── 패션 ───────── */

export const FASHION_STYLES = ["스트릿", "캐주얼", "미니멀", "빈티지", "Y2K", "캠퍼스룩", "고프코어", "시티보이", "걸리시", "페미닌", "모던", "스포티", "클래식", "아메카지", "오피스룩", "복합"] as const;
export type FashionStyle = (typeof FASHION_STYLES)[number];

export const WARDROBE_CATEGORIES = ["top", "bottom", "outer", "shoes", "hat", "bag", "accessory"] as const;
export type WardrobeCategory = (typeof WARDROBE_CATEGORIES)[number];
export const CATEGORY_LABEL: Record<WardrobeCategory, string> = { top: "상의", bottom: "하의", outer: "아우터", shoes: "신발", hat: "모자", bag: "가방", accessory: "액세서리" };

export const SEASONS = ["spring", "summer", "fall", "winter"] as const;
export type Season = (typeof SEASONS)[number];
export const OCCASIONS = ["campus", "casual", "date", "work", "workout", "home", "night", "travel"] as const;
export type Occasion = (typeof OCCASIONS)[number];
export const PRICE_TIERS = ["low", "mid", "high"] as const;

export type WardrobeItem = {
  id: string;
  category: WardrobeCategory;
  /** 이미지 모델용 영어 이름 (색 포함) */
  name: string;
  /** 화면용 한국어 이름 */
  nameKo: string;
  color: string;
  material: string;
  seasons: Season[];
  occasions: Occasion[];
  priceTier: (typeof PRICE_TIERS)[number];
  /** 선호도 1~5 */
  preference: number;
  /** 보온 0~3 (아우터·니트 고를 때) */
  warmth: number;
  lastWorn?: string;
};

/** 노출 성향: 사진에서 얼마나 드러내는 옷을 입는지 (기본 normal) */
export const EXPOSURE_LEVELS = ["modest", "normal", "bold"] as const;
export type Exposure = (typeof EXPOSURE_LEVELS)[number];
export const EXPOSURE_LABEL: Record<Exposure, string> = { modest: "단정 (가리는 옷)", normal: "보통", bold: "과감 (노출 있는 옷도)" };

export type FashionProfile = {
  primary: FashionStyle;
  secondary: FashionStyle;
  /** 패션 관심도 0~100 */
  interest: number;
  budget: (typeof PRICE_TIERS)[number];
  fit: "oversized" | "regular" | "slim" | "mixed";
  palette: string[];
  /** 이 사람에게 어울리지 않아 피하는 스타일 (영어) */
  avoid: string[];
  /** 나이대 스타일링 메모 (한국어) */
  notes: string;
  /** 평소 화장 (영어) */
  makeup: string;
  /** 노출 성향 (없으면 normal) */
  exposure?: Exposure;
};

/* ───────── 촬영 성향 ───────── */

export const PROFILE_PIC_TYPES = ["mirror_partial", "natural_selfie", "cafe", "night_flash", "side_profile", "cap", "friend_taken", "travel", "mood_no_face"] as const;
export type ProfilePicType = (typeof PROFILE_PIC_TYPES)[number];
export const PROFILE_PIC_LABEL: Record<ProfilePicType, string> = {
  mirror_partial: "얼굴 일부 가린 거울 셀카",
  natural_selfie: "자연스러운 셀카",
  cafe: "카페 사진",
  night_flash: "밤 플래시 사진",
  side_profile: "옆모습",
  cap: "모자 쓴 사진",
  friend_taken: "친구가 찍어 준 사진",
  travel: "여행 사진",
  mood_no_face: "얼굴 없는 분위기 사진",
};

export const FREQS = ["rare", "weekly", "few_days", "daily"] as const;
export type Freq = (typeof FREQS)[number];
export const FREQ_LABEL: Record<Freq, string> = { rare: "가끔", weekly: "주 1회쯤", few_days: "2~3일에 한 번", daily: "거의 매일" };

export type PhotographyProfile = {
  /** 휴대폰 (브랜드·로고 없이 일반 묘사) */
  phone: string;
  /** 전면 카메라를 쓰는 비율 0~100 (나머지는 후면) */
  frontCamera: number;
  mirrorSelfie: number;
  topDown: number;
  fullBody: number;
  faceExposure: "full" | "partial" | "hidden";
  editing: "none" | "light" | "moderate";
  flash: "never" | "night" | "often";
  angles: string[];
  colorTone: "warm" | "cool" | "neutral" | "faded" | "bright";
  postFreq: { photo: Freq; story: Freq; feed: Freq };
  expressions: string[];
  tidiness: "tidy" | "normal" | "messy";
  textOverlay: "none" | "sometimes" | "often";
  profilePic: ProfilePicType;
  /** 즐겨 찍는 대상 (영어: food, scenery, pets...) */
  subjects: string[];
  notes: string;
};

/* ───────── 2D 화풍 ───────── */

export const ART_STYLES = ["korean_webtoon", "japanese_anime", "semi_realistic", "casual_illust", "game_illust", "sns_illust"] as const;
export type ArtStyle = (typeof ART_STYLES)[number];
export const ART_STYLE_LABEL: Record<ArtStyle, string> = {
  korean_webtoon: "한국 웹툰",
  japanese_anime: "일본 애니메이션",
  semi_realistic: "반실사 일러스트",
  casual_illust: "캐주얼 일러스트",
  game_illust: "게임 캐릭터 일러스트",
  sns_illust: "감성 SNS 일러스트",
};

/* ───────── 기준 이미지 (Identity Pack) ───────── */

export const IDENTITY_SHOTS = ["front", "threeQuarter", "side", "upper", "full"] as const;
export type IdentityShot = (typeof IDENTITY_SHOTS)[number];
export const IDENTITY_LABEL: Record<IdentityShot, string> = { front: "정면 얼굴", threeQuarter: "45도 얼굴", side: "옆얼굴", upper: "상반신", full: "전신" };

export type IdentityPack = Partial<Record<IdentityShot, string>> & {
  generatedAt?: string;
  model?: string;
};

/* ───────── 외형 변화 이벤트 ───────── */

export type AppearanceEvent = {
  at: string;
  kind: "haircut" | "dye" | "perm" | "weight" | "training" | "other";
  note: string;
};

/* ───────── 전체 ───────── */

export const LOOK_PARTS = ["body", "face", "hair", "fashion", "photography"] as const;
export type LookPart = (typeof LOOK_PARTS)[number];
export const LOOK_PART_LABEL: Record<LookPart, string> = { body: "신체", face: "얼굴", hair: "머리", fashion: "패션", photography: "사진 성향" };

export type Look = {
  version: 1;
  /** 생성 시드 (기본 캐릭터는 ID) */
  seed: string;
  renderStyle: "realistic" | "anime";
  /** 2D 캐릭터의 고정 화풍 */
  artStyle?: ArtStyle;
  body: Body;
  face: Face;
  hair: Hair;
  fashion: FashionProfile;
  wardrobe: WardrobeItem[];
  photography: PhotographyProfile;
  /** 잠근 부분은 자동 생성으로 바뀌지 않는다 */
  locks: Partial<Record<LookPart, boolean>>;
  identity: IdentityPack;
  events: AppearanceEvent[];
  updatedAt: string;
};

/** 외형 자동 생성에 쓰는 캐릭터 기본 정보 */
export type LookBasics = {
  name: string;
  age: number;
  gender: Gender;
  job?: string;
  hobbies?: string[];
  description?: string;
  personality?: string;
  imageStyle: "anime" | "realistic";
  /** 게임 안 외모 수준 0~100 */
  looks?: number;
  /** 재력 0~100 */
  wealth?: number;
};

/* ───────── 사진 종류 ───────── */

/** DM·피드·스토리에서 쓰는 사진 종류 */
export const SHOT_KINDS = ["profile", "selfie", "mirror", "ootd_top", "ootd_full", "night", "daily", "friend", "story"] as const;
export type ShotKind = (typeof SHOT_KINDS)[number];
export const SHOT_LABEL: Record<ShotKind, string> = {
  profile: "프로필 사진",
  selfie: "셀카",
  mirror: "거울 셀카",
  ootd_top: "항공샷 OOTD",
  ootd_full: "전신 OOTD",
  night: "밤 사진",
  daily: "일상 사진",
  friend: "친구가 찍어 준 사진",
  story: "스토리",
};

/** DM에서 캐릭터가 보낼 수 있는 사진 종류 */
export const DM_PHOTO_KINDS = ["selfie", "mirror", "ootd_top", "ootd_full", "night", "daily", "friend"] as const;
export type DmPhotoKind = (typeof DM_PHOTO_KINDS)[number];

/** 품질 검사 점수 이름 (0~10) */
export const QA_KEYS = [
  "identity",
  "ageStyle",
  "faceStructure",
  "bodyProportion",
  "outfitMatch",
  "hairMatch",
  "composition",
  "smartphoneFeel",
  "notCommercial",
  "anatomy",
  "hands",
  "mirror",
  "context",
  "noText",
  "renderStyle",
  "handLogic",
  "cleanDetails",
  "cameraHolder",
  "appeal",
] as const;
export type QaKey = (typeof QA_KEYS)[number];
export const QA_LABEL: Record<QaKey, string> = {
  identity: "동일 인물",
  ageStyle: "나이에 맞는 스타일",
  faceStructure: "얼굴 구조",
  bodyProportion: "신체 비율",
  outfitMatch: "오늘 옷 일치",
  hairMatch: "머리 일치",
  composition: "요청 구도",
  smartphoneFeel: "폰 사진 느낌",
  notCommercial: "광고·화보 아님",
  anatomy: "해부학",
  hands: "손·손가락",
  mirror: "거울 반사",
  context: "배경·상황",
  noText: "글자·워터마크 없음",
  renderStyle: "실사/2D 유지",
  handLogic: "손 개수·촬영 논리",
  cleanDetails: "잔실밥·배경 인물",
  cameraHolder: "찍은 사람 일치",
  appeal: "외모 수준 일치",
};

export type QaResult = {
  /** 해당 없는 항목은 null */
  scores: Partial<Record<QaKey, number | null>>;
  /** 0~100 */
  overall: number;
  pass: boolean;
  issues: string[];
  fix: string;
  /** 모델이 본 인상 (추정치일 뿐 실제 나이를 잰 값이 아님) */
  apparentAge?: string;
  /** 꼭 지켜야 하는데 어긴 것 (예: 앞머리 불일치, 머리색 변화, 실내 모자) */
  flags?: string[];
  checkedAt: string;
  error?: string;
};
