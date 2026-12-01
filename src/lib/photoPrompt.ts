// 사진 한 장을 위한 프롬프트를 캐릭터·사진 종류·지금 상황으로 채운다.
// 목표: 광고·화보·스톡 사진이 아니라, 한국 인스타에 평범한 사람이 폰으로 올린 사진.

import { rng } from "./compat";
import { DEFAULT_LOOKS, appealTier, faceSizeText, jobKindOf, signalsOf, type JobKind } from "./lookGen";
import type { ArtStyle, Exposure, IdentityShot, Look, LookBasics, ProfilePicType, ShotKind, WardrobeItem } from "./lookTypes";
import type { RefCard } from "./references";

export type PromptSubject = Pick<LookBasics, "name" | "age" | "gender" | "job" | "hobbies" | "description" | "personality">;

export type PromptSituation = {
  activityEn: string;
  activityKo: string;
  indoor: boolean;
  mode: "out" | "work" | "workout" | "home";
  weatherEn: string;
  timeEn: string;
  items: WardrobeItem[];
};

export type PromptRef = { role: "identity" | "outfit" | "style"; label: string };

export type PromptInput = {
  kind: ShotKind;
  /** 스토리일 때 어떤 구도로 찍는지 */
  base?: Exclude<ShotKind, "story">;
  subject: PromptSubject;
  look: Look;
  situation: PromptSituation;
  /** 대화 모델이나 피드 계획이 정한 장면 (영어) */
  scene?: string;
  cards: { composition: RefCard | null; style: RefCard | null };
  /** 첨부한 이미지 순서대로 */
  refs: PromptRef[];
  /** 품질 검사가 돌려준 고칠 점 */
  fix?: string;
  /** ootd_full이 거울인지 친구가 찍은 건지 */
  variant?: "mirror" | "friend";
  profileType?: ProfilePicType;
  /** 이번 사진에서 모자·마스크·선글라스를 쓰는지 (decideWear) */
  wear?: Wear;
  /** 지금 친구와 같이 있는지 (친구가 찍어 주는 사진은 이때만) */
  withFriend?: boolean;
  /** 이번 사진의 화장 (decideMakeup). 없으면 평소 화장 */
  makeup?: MakeupPlan | null;
  /** 이번 사진의 노출 정도 (decideExposure) */
  exposure?: ExposurePlan;
};

/** 얼굴을 가리는 소품: 사진마다 따로 정한다 */
export type Wear = { hat: boolean; mask: boolean; sunglasses: boolean };
const NO_WEAR: Wear = { hat: false, mask: false, sunglasses: false };

const isMask = (i: WardrobeItem) => i.category === "accessory" && /\bmask\b/i.test(i.name);
const isSunglasses = (i: WardrobeItem) => i.category === "accessory" && /sunglasses/i.test(i.name);

/**
 * 모자·마스크·선글라스를 이번 사진에서 쓸지 정한다.
 * - 실내(도서관·카페·집·강의실·PC방 등)에서는 벗는다
 * - 밖에서도 3장 중 1장 정도만 (얼굴을 늘 가리는 사람은 조금 더 자주)
 * - 프로필·얼굴 셀카에는 촬영 습관이 그럴 때만 (프로필 유형이 '모자', 얼굴을 늘 가림)
 */
export function decideWear(o: {
  kind: ShotKind;
  base?: ShotKind;
  profileType?: ProfilePicType;
  look: Look;
  items: WardrobeItem[];
  indoor: boolean;
  night: boolean;
  transit?: boolean;
  seed: string;
}): Wear {
  const k = o.kind === "story" ? (o.base ?? "selfie") : o.kind;
  if (k === "daily") return NO_WEAR;
  const p = o.look.photography;
  const r = rng(`wear:${o.seed}`);
  const faceShot = k === "profile" || k === "selfie";
  const hidden = p.faceExposure === "hidden";
  const outside = !o.indoor;
  let hat = false;
  if (k === "profile" && (o.profileType ?? p.profilePic) === "cap") hat = true;
  else if (outside && o.items.some((i) => i.category === "hat")) hat = faceShot ? hidden && r() < 0.5 : r() < (hidden ? 0.5 : 1 / 3);
  let mask = false;
  if ((outside || o.transit) && (o.night || o.transit) && (!faceShot || hidden) && (o.items.some(isMask) || hidden)) mask = r() < (hidden ? 0.35 : p.faceExposure === "partial" ? 0.12 : 0);
  let sunglasses = false;
  if (outside && !o.night && (!faceShot || hidden) && o.items.some(isSunglasses)) sunglasses = r() < 0.25;
  return { hat, mask, sunglasses };
}

export const SHOT_SPEC: Record<ShotKind, { aspect: string; size: [number, number] }> = {
  profile: { aspect: "1:1", size: [640, 640] },
  selfie: { aspect: "3:4", size: [768, 1024] },
  mirror: { aspect: "3:4", size: [768, 1024] },
  ootd_top: { aspect: "3:4", size: [768, 1024] },
  ootd_full: { aspect: "3:4", size: [768, 1024] },
  night: { aspect: "3:4", size: [768, 1024] },
  daily: { aspect: "3:4", size: [768, 1024] },
  friend: { aspect: "3:4", size: [768, 1024] },
  story: { aspect: "9:16", size: [720, 1280] },
};

/** 사진 종류별로 첨부할 기준 이미지 (앞쪽이 우선, 최대 2장) */
export function identityShotsFor(kind: ShotKind, opts: { base?: ShotKind; profileType?: ProfilePicType; variant?: "mirror" | "friend" } = {}): IdentityShot[] {
  const k = kind === "story" ? (opts.base ?? "selfie") : kind;
  if (k === "profile") return opts.profileType === "mood_no_face" ? ["upper"] : opts.profileType === "friend_taken" || opts.profileType === "travel" ? ["front", "full"] : ["threeQuarter", "front"];
  if (k === "selfie" || k === "night") return ["front", "threeQuarter"];
  if (k === "mirror") return ["front", "upper"];
  if (k === "ootd_top") return ["full", "front"];
  if (k === "ootd_full" || k === "friend") return ["full", "front"];
  return [];
}

const ART_STYLE_EN: Record<ArtStyle, string> = {
  korean_webtoon: "Korean webtoon style: clean thin line art, flat cel shading with soft gradients, semi-realistic adult proportions, slightly enlarged expressive eyes with simple highlights, digital webtoon coloring",
  japanese_anime: "Japanese TV-anime style: crisp line art, two-tone cel shading, large eyes with layered highlights, anime hair clumps, adult proportions",
  semi_realistic: "semi-realistic digital illustration: painterly rendering, realistic proportions and lighting, soft visible brushwork, slightly stylized eyes",
  casual_illust: "casual flat illustration: simple shapes, thin outlines, limited palette, cute but clearly adult proportions",
  game_illust: "game character illustration: polished rendering, sharp highlights, clean silhouettes, adult proportions (not chibi)",
  sns_illust: "Korean emotional SNS illustration (gamseong illust): soft muted pastel palette, delicate thin lines, airy light, gentle paper grain, calm mood",
};

const JOB_EN: Record<JobKind, string> = {
  student: "university student",
  cafe: "barista",
  gym: "fitness trainer",
  office: "office worker",
  creative: "creative worker",
  freelance: "young adult",
};

const LIFESTYLE_EN: Record<JobKind, string> = {
  student: "Lifestyle: lectures, assignments, campus cafes and libraries, part-time job, small studio apartment (one-room), modest student budget.",
  cafe: "Lifestyle: cafe shifts behind the counter, music after work, small rented room, modest budget.",
  gym: "Lifestyle: early mornings, training clients at a neighborhood gym, running, meal-prep lunch boxes.",
  office: "Lifestyle: subway commute, office desk work, after-work meals, weekend rest.",
  creative: "Lifestyle: irregular hours, working from cafes and home desks.",
  freelance: "Lifestyle: ordinary everyday Seoul life.",
};

const genderEn = (g: PromptSubject["gender"]) => (g === "남성" ? "man" : "woman");

/** 나이·직업에 맞는 스타일링 지시 (예: 22세 대학생이 회사원처럼 보이지 않게) */
export function ageStylingBlock(s: PromptSubject, look: Look): string {
  const kind = jobKindOf(s);
  const sig = signalsOf({ ...s, imageStyle: look.renderStyle });
  const f = look.fashion;
  const role = kind === "student" ? "university student" : JOB_EN[kind];
  const lines: string[] = [];
  if (s.age <= 24) {
    lines.push(
      `Early-twenties ${role} styling (${s.age} years old): ${kind === "student" ? "campus casual" : "young everyday casual"} like ${s.age <= 21 ? "hoodies, sweatshirts, denim, cardigans and sneakers" : "trendy casual, street, minimal or vintage pieces, cafe-and-campus outfits"}.`,
      "Avoid office-worker, luxury-brand-ambassador, professional-model or corporate-influencer styling.",
      "Do not age the character up through formal makeup, corporate clothing, editorial posing or commercial lighting.",
      "Keep an unambiguously adult appearance (a real 19+ adult, never childlike, no school uniform).",
    );
  } else if (s.age <= 29) {
    lines.push(
      `Late-twenties ${role} (${s.age}): everyday clothes that fit the job and lifestyle${sig.gymJob || sig.strength ? " (sporty, practical, often training wear)" : kind === "office" ? " (business-casual commute on weekdays, relaxed casual after work)" : ""}.`,
      "An ordinary person's outfit, not a fashion campaign; do not make them look older than their age or like a luxury influencer.",
    );
  } else {
    lines.push(
      `${s.age}-year-old ${role}: styling driven by job and personal taste, natural for their age — neither aged-up nor dressed like a college student.`,
      "An ordinary person's everyday look, not an editorial or a brand campaign.",
    );
  }
  lines.push(`Personal taste: mostly ${f.primary} with some ${f.secondary} (${f.fit} fit; palette ${f.palette.join(", ")}). Avoid: ${f.avoid.join(", ")}.`);
  return lines.join(" ");
}

function identityBlock(s: PromptSubject, look: Look): string {
  return `Fictional ${s.age}-year-old Korean ${genderEn(s.gender)} named ${s.name}. FACE: ${look.face.description}`;
}

/** 머리색: 모델이 한 톤 밝게/붉게 바꾸지 않도록 구체적으로 */
const HAIR_COLOR_EN: Record<Look["hair"]["color"], string> = {
  "natural black": "natural black (deep black, no brown or blue tint, no highlights)",
  "soft black": "soft black (very dark brown-black, reads as black indoors)",
  "dark brown": "dark brown (deep, close to black indoors, no red or orange)",
  "ash brown": "ash brown (cool grayish medium brown, no red or orange)",
  "milk brown": "milk brown (soft light-medium beige brown like milk tea, neutral-cool; NOT reddish, NOT orange or copper, NOT dark brown, NOT blonde)",
  "chocolate brown": "chocolate brown (warm medium-dark brown, not red, not orange)",
  "ash gray": "ash gray (dyed grayish ash tone, not silver-white, not brown)",
  "dark blonde": "dark blonde (dyed light golden-beige brown, not platinum, not orange)",
};
const BANGS_EN: Record<Look["hair"]["bangs"], string> = {
  none: "NO bangs at all — the forehead is visible and the front hair is parted away to the sides; never add bangs or a fringe",
  "see-through": "see-through bangs (Korean '시스루뱅') — a clearly visible thin, airy fringe of separated strands falling from the hairline over the forehead to just above the brows, with forehead skin showing between the strands; clearly a fringe, not center-parted hair pulled to the sides — always present",
  full: "full blunt bangs covering the forehead down to the brows — always present",
  "side-swept": "side-swept bangs falling across one side of the forehead — always present",
  curtain: "curtain bangs (Korean '커튼뱅') — a clearly visible shorter fringe that starts at the hairline, parted in the middle and sweeping to both sides to end around the cheekbones; clearly shorter than the rest of the hair and recognizable as bangs, not just long face-framing layers (not a full blunt fringe either) — always present",
  comma: "comma bangs (Korean '쉼표머리') curving inward at the brow — always present",
};
const PARTING_EN: Record<Look["hair"]["parting"], string> = { center: "center part", side: "side part", none: "no visible part", "6:4": "slightly off-center (6:4) part" };

/** 이마를 덮는 앞머리가 있으면 가르마는 앞머리 뒤에서 시작한다고 적는다 (가르마 때문에 앞머리가 사라지지 않게) */
function partingText(h: Look["hair"]): string {
  const p = PARTING_EN[h.parting];
  if (h.parting === "none" || !["see-through", "full", "comma"].includes(h.bangs)) return p;
  return `${p} behind the bangs (the part starts behind the fringe; the bangs stay down over the forehead and are not split to the sides)`;
}

/** 사진마다 반드시 지킬 머리 조건 (기준 이미지와 같은 머리) */
export function hairSpec(look: Look, mode: PromptSituation["mode"] = "out", hatOn = false): string {
  const h = look.hair;
  const styling = currentHair(look, mode);
  return [
    "HARD CONSTRAINT — identical in every photo and matching the identity reference.",
    `Color: ${HAIR_COLOR_EN[h.color]}${h.dyed ? ", dyed with slightly darker regrowth at the roots" : ""}.`,
    `Length: ${h.length} length. Natural texture: ${h.texture}${/curl|wave|perm/i.test(styling) ? " (only today's styling changes the ends)" : ""}.`,
    `Parting: ${partingText(h)}. Bangs: ${BANGS_EN[h.bangs]}.`,
    `Thickness ${h.thickness}, volume ${h.volume}.`,
    `Today's styling: ${styling}${hatOn ? " (under the cap, with the same color, length and bangs visible below the brim)" : ""}.`,
    "Do not lighten, darken, redden or change the hair color shade, do not add or remove bangs, and do not change the parting or texture.",
  ].join(" ");
}

/** 품질 검사용 머리 설명 */
export function hairCheckText(look: Look, mode?: PromptSituation["mode"]): string {
  const h = look.hair;
  const styling = mode ? ` Today's styling: ${currentHair(look, mode)} (tied up, clipped or messy is fine when the styling says so; judge color, bangs and length).` : "";
  return `${HAIR_COLOR_EN[h.color]}; ${h.length} length; ${h.texture}; ${partingText(h)}; bangs: ${h.bangs === "none" ? "NONE (any bangs/fringe is a mismatch)" : `${h.bangs} (missing bangs is a mismatch)`}.${styling}`;
}

function bodyBlock(look: Look): string {
  const b = look.body;
  const size = look.face.size ?? (/woman/.test(b.description) ? "small" : "medium");
  return `Approximate measurements (keep the proportions, numbers are a guide): ${b.heightCm} cm, ${b.weightKg} kg, shoulder width ~${b.shoulderWidthCm} cm, chest ~${b.chestCm} cm, waist ~${b.waistCm} cm, hips ~${b.hipCm} cm, thigh ~${b.thighCm} cm. ${b.description} HEAD: ${faceSizeText(size, !/man/.test(b.description))} (this overrides the heads-tall number above).`;
}

function currentHair(look: Look, mode: PromptSituation["mode"]): string {
  const h = look.hair;
  if (mode === "workout") return h.situational.workout;
  if (mode === "home") return h.situational.home;
  if (mode === "work") return h.situational.work;
  return h.usualStyle;
}

/* ───────── 화장 ───────── */

/** full: 외출·데이트 / light: 평소(집에서는 아직 안 지운 화장) / minimal: 운동 / bare: 쌩얼(집 + 호감도 높을 때만) / groomed: 남성 기본 */
export type MakeupLevel = "full" | "light" | "minimal" | "bare" | "groomed";
export type MakeupPlan = { level: MakeupLevel; text: string };

/** 장소·상황으로 본 외출 정도 (화장·옷차림을 정할 때) */
export type Occasion = "home" | "gym" | "daily" | "goingOut";

const GOING_OUT_RE = /\b(date|party|club|bar|pub|pocha|drinks|wine|cocktails?|concert|gig|wedding|night out|going out|birthday|festival)\b|데이트|파티|술집|포차|클럽|공연|생일|축제/i;
const GYM_RE = /\b(gym|workout|training|running|pilates|yoga)\b|헬스|운동/i;
const GYM_KEYS = ["gymPt", "gymWorkout", "gymCounter", "run", "basketball"];

export function occasionOf(o: { atHome: boolean; mode: PromptSituation["mode"]; scene?: string; activityEn: string; activityKey?: string }): Occasion {
  // 집이라도 나갈 준비 중이면 외출 화장·옷차림
  if (o.atHome && o.scene && /getting ready|before (going|heading) out|about to (go|head) out|나갈 준비/i.test(o.scene)) return "goingOut";
  if (o.atHome) return "home";
  if (o.scene ? GYM_RE.test(o.scene) : o.mode === "workout" || GYM_KEYS.includes(o.activityKey ?? "")) return "gym";
  if (o.scene ? GOING_OUT_RE.test(o.scene) : o.activityKey === "friends" || GOING_OUT_RE.test(o.activityEn)) return "goingOut";
  return "daily";
}

const MAKEUP_DAILY: Record<ReturnType<typeof appealTier>, string> = {
  veryPretty:
    "Polished, flawless natural Korean makeup: an even, luminous glowy base, groomed straight brows, a thin slightly extended eyeliner, curled lashes, subtle shimmer on the lids and aegyo-sal, a soft natural flush and a glossy MLBB or rosy lip tint.",
  pretty:
    "Polished natural Korean makeup: an even glowy base, groomed straight brows, a thin slightly extended eyeliner, curled lashes, a little shimmer on the lids or aegyo-sal, a soft flush and a glossy rosy or coral lip tint.",
  average:
    "Light natural Korean daily makeup (the Instagram 'glass skin' look): dewy glowy base, natural flush, soft straight brows, a thin slightly extended eyeliner, curled lashes, a little shimmer on the aegyo-sal, glossy pink or coral gradient lips.",
  plain: "Simple basic everyday makeup: a light cushion base, filled-in brows, a little mascara and a lip tint — plainer than an Instagram look, but she is clearly wearing makeup.",
};
const MAKEUP_GOING_OUT =
  "Going-out version, fuller than her daily makeup: more defined eyeliner with a little glitter on the lids or aegyo-sal, fuller curled lashes and a stronger lip (rosy, berry or red tint or gloss). Still natural Korean makeup, not stage or editorial makeup.";
const MAKEUP_GYM = "Minimal gym makeup: sunscreen glow, groomed brows, at most waterproof mascara and a tinted lip balm — light, not bare and not glam.";
const MAKEUP_HOME = "She is at home but has not taken her makeup off yet: an even light base, groomed brows and a lip tint, a little more relaxed than when she is out.";
const MAKEUP_BARE =
  "BARE FACE (Korean 'ssaeng-eol') — no makeup at all: natural skin with slight real texture (visible pores, a little redness or under-eye shadow), natural brows, natural lip color; no eyeliner, no mascara, no lip tint, no shimmer. Ignore any makeup mentioned in FACE for this photo only; the face structure, eyes, nose and lips are unchanged and clearly the same person. An unguarded, intimate at-home photo she only sends to someone she trusts.";

/**
 * 이번 사진의 화장을 정한다.
 * - 밖(일상·캠퍼스·카페)은 가벼운 데일리, 데이트·술자리·공연은 조금 더 진하게, 운동은 최소한 (맨얼굴은 아님)
 * - 외모 수준이 높을수록 더 정돈된 화장, 낮으면 기본 화장
 * - 쌩얼은 집에서, 호감도 60 이상인 상대에게만. 그 밖에는 집에서도 화장이 남아 있다
 * - 남성은 피부·눈썹 정돈만 (외형에 화장이 적혀 있을 때만 그 화장)
 */
export function decideMakeup(o: { look: Look; gender: PromptSubject["gender"]; occasion: Occasion; affinity?: number; slot?: string; seed: string }): MakeupPlan {
  if (o.gender === "남성") {
    const own = o.look.fashion.makeup;
    const has = !!own && !/^no makeup/i.test(own) && /makeup|bb|concealer|tint|liner|cushion/i.test(own);
    return { level: "groomed", text: `Groomed men's look: clean, clear skin and neatly groomed brows${has ? `; ${own}` : "; no visible makeup"}.` };
  }
  const tier = appealTier(o.look.face.appeal ?? DEFAULT_LOOKS);
  if (o.occasion === "home") {
    const close = (o.affinity ?? 0) >= 60;
    const intimateTime = ["late", "night", "dawn", "morning"].includes(o.slot ?? "");
    if (close && rng(`makeup:${o.seed}`)() < (intimateTime ? 0.85 : 0.5)) return { level: "bare", text: MAKEUP_BARE };
    return { level: "light", text: MAKEUP_HOME };
  }
  if (o.occasion === "gym") return { level: "minimal", text: MAKEUP_GYM };
  // 캐릭터마다 정해 둔 화장 계열이 있으면 그걸 쓴다 (등급별 공통 화장을 쓰면 모두 같은 얼굴처럼 보인다)
  const own = isUlzzang(o.look) ? `Her own makeup style: ${o.look.fashion.makeup}.` : MAKEUP_DAILY[tier];
  if (o.occasion === "goingOut") return { level: "full", text: `${own} ${MAKEUP_GOING_OUT}` };
  return { level: "light", text: own };
}

/* ───────── 노출 정도 ───────── */

/** covered: 단정 / everyday: 평범한 옷차림 / fitted: 몸에 맞는 옷·오프숄더 / revealing: 가슴골이 보이는 옷 (과감한 캐릭터만) */
export type ExposureUse = "covered" | "everyday" | "fitted" | "revealing";
export type ExposurePlan = { level: Exposure; used: ExposureUse; text: string; refusedFrom?: ExposureUse };

/** 상대가 가슴골·브이넥 옷을 요청한 말 (사진 장면에 들어간다) */
const WANT_REVEAL_RE = /가슴골|가슴 (이|보이)|브이넥|딥\s?브이|딥 V|노출|섹시|cleavage|deep v|low-cut|plunging|low neck/i;
const SWIM_RE = /\b(beach|pool|swim(ming)?|resort|waterpark|ocean|seaside)\b|바다|해변|수영장|워터파크/i;
const EXPOSURE_TEXT = {
  covered: "Covered, modest styling: necklines at the collarbone or higher, no crop tops, no off-shoulder tops, skirts and shorts at knee length or longer.",
  everyday: "Everyday Korean fashion exactly as listed; no deliberately revealing styling and no chest-focused framing.",
  fittedF: "Fitted, figure-flattering styling: the top is worn fitted or slightly cropped (a fitted ribbed knit, a V-neck tee, a square-neck top or off the shoulder); stylish and confident, not deliberately revealing.",
  fittedM: "Fitted clothes that show the build: a fitted tee or knit with the sleeves pushed up or an open collar (sleeveless at the gym); nothing more revealing.",
};

const OPEN_TOPS = [
  "a deep V-neck chiffon blouse with the top buttons open",
  "a fitted deep V-neck T-shirt",
  "a body-hugging ribbed knit with a low scoop or V neckline",
  "a square-neck fitted top",
  "a wrap blouse tied at the waist",
  "a cropped fitted top",
  "a sleeveless fitted top with a low neckline",
];
function pickTop(o: { seed?: string }): string {
  const r = rng(`top:${o.seed ?? ""}`)();
  return OPEN_TOPS[Math.floor(r * OPEN_TOPS.length) % OPEN_TOPS.length];
}

function revealingText(o: { occasion: Occasion; indoor: boolean; scene?: string; seed?: string }): string {
  const tail = "Natural cleavage that follows from the neckline and her fixed body proportions is fine (do not enlarge or change her body); ordinary tasteful adult Instagram fashion — not explicit, no lingerie, no sexualized posing, no school uniform.";
  if (o.scene && SWIM_RE.test(o.scene)) return `A bikini or a swimsuit with a deep neckline, as is normal at a beach or pool. ${tail}`;
  if (o.occasion === "gym") return `Training wear: a sports bra or a cropped fitted training top with leggings. ${tail}`;
  if (o.occasion === "home") return `Homewear she feels confident in: a fitted low-cut camisole or tank top with thin straps instead of the listed top. ${tail}`;
  if (!o.indoor) return `The outerwear is worn open over a low-cut fitted top (deep V-neck or square neck) that replaces the listed top, so the neckline shows between the open coat. ${tail}`;
  if (o.occasion === "goingOut") return `A going-out version of her outfit: ${pickTop(o)}, or a fitted dress with a V or square neckline, in her outfit's colors instead of the listed top. ${tail}`;
  return `One of these ordinary adult tops instead of the listed top, in her outfit's colors: ${pickTop(o)}. ${tail}`;
}

/**
 * 이번 사진의 노출 정도를 정한다. 캐릭터의 노출 성향(modest/normal/bold)이 기준이다.
 * - bold: 스토리·DM에서는 가슴골이 보이는 옷도 (DM은 호감도가 높을수록 자주, 60 이상이면 대부분). 피드·프로필은 한 단계 얌전하게
 * - normal: 평범한 옷차림, 외출 때 가끔 몸에 맞는 옷이나 오프숄더
 * - modest: 가리는 옷
 * 어떤 경우에도 노출·속옷 사진·성적인 포즈는 없다.
 */
export function decideExposure(o: {
  look: Look;
  gender: PromptSubject["gender"];
  purpose?: string;
  occasion: Occasion;
  indoor: boolean;
  scene?: string;
  affinity?: number;
  faceShown: boolean;
  seed: string;
}): ExposurePlan {
  const level: Exposure = o.look.fashion.exposure ?? "normal";
  const r = rng(`exposure:${o.seed}`)();
  const plan = (used: ExposureUse, text: string): ExposurePlan => ({ level, used, text });
  const male = o.gender === "남성";
  // 가슴골·브이넥 같은 옷을 콕 집어 요청했으면 캐릭터 기본 성향·구도와 상관없이 그 옷으로 찍는다
  if (!male && WANT_REVEAL_RE.test(o.scene ?? "")) return plan("revealing", revealingText(o));
  if (level === "modest") return plan("covered", EXPOSURE_TEXT.covered);
  if (!o.faceShown) return plan("everyday", EXPOSURE_TEXT.everyday);
  if (level === "normal") return o.occasion === "goingOut" && !male && r < 0.3 ? plan("fitted", EXPOSURE_TEXT.fittedF) : plan("everyday", EXPOSURE_TEXT.everyday);
  // bold
  if (male) return plan("fitted", EXPOSURE_TEXT.fittedM);
  const fitted = plan("fitted", EXPOSURE_TEXT.fittedF);
  // 과감한 성인 캐릭터의 취향대로 (호감도가 높다고 노출을 올리지 않는다). 게시물·프로필도 가끔은 파인 옷을 입는다
  const p = o.purpose === "profile" ? 0.25 : o.purpose === "feed" ? 0.4 : o.purpose === "story" ? (o.occasion === "daily" ? 0.35 : 0.55) : o.occasion === "gym" ? 0.4 : 0.5;
  return r < p ? plan("revealing", revealingText(o)) : fitted;
}

/** 거절·안전 문제로 얌전한 옷차림으로 다시 찍을 때 */
export function tamerExposure(e: ExposurePlan): ExposurePlan {
  return { level: e.level, used: "everyday", text: EXPOSURE_TEXT.everyday, refusedFrom: e.used };
}

function currentMakeup(look: Look, mode: PromptSituation["mode"], s: PromptSubject): string {
  if (s.gender === "남성") return "Groomed clean skin and brows, no visible makeup.";
  if (mode === "workout") return MAKEUP_GYM;
  return MAKEUP_DAILY[appealTier(look.face.appeal ?? DEFAULT_LOOKS)];
}

/** 이번 사진에 실제로 걸치는 것과 빼는 것 */
export function wornItems(items: WardrobeItem[], wear: Wear): { worn: WardrobeItem[]; off: WardrobeItem[] } {
  const keep = (i: WardrobeItem) => (i.category === "hat" ? wear.hat : isMask(i) ? wear.mask : isSunglasses(i) ? wear.sunglasses : true);
  return { worn: items.filter(keep), off: items.filter((i) => !keep(i)) };
}

function outfitText(all: WardrobeItem[], indoor: boolean, kind: ShotKind, wear: Wear): string {
  if (!all.length) return "simple everyday clothes. No hat, cap, face mask or sunglasses.";
  const { worn: items, off } = wornItems(all, wear);
  const by = (cat: string) => items.filter((i) => i.category === cat).map((i) => i.name);
  const outer = by("outer");
  const parts = [
    `top: ${by("top").join(" + ") || "a plain top"}`,
    `bottom: ${by("bottom").join(", ") || "jeans"}`,
    outer.length ? (indoor ? `outerwear (${outer.join(", ")}) is taken off indoors — hung on a chair, held over the arm or out of frame` : `outerwear worn: ${outer.join(", ")}`) : "",
    by("shoes").length ? `shoes: ${by("shoes").join(", ")}` : "",
    by("hat").length ? `hat: ${by("hat").join(", ")}` : "",
    by("bag").length ? `bag: ${by("bag").join(", ")}` : "",
    by("accessory").length ? `accessories: ${by("accessory").join(", ")}` : "",
  ].filter(Boolean);
  const note = kind === "ootd_top" || kind === "ootd_full" || kind === "mirror" || kind === "friend" ? " Show this exact outfit clearly; it is today's outfit and must match other photos from today." : " Only what fits in the frame is visible.";
  const none = [!wear.hat && "hat, cap or beanie", !wear.mask && "face mask", !wear.sunglasses && "sunglasses"].filter(Boolean).join(", ");
  const offText = off.length ? ` NOT worn in this photo: ${off.map((i) => i.name).join(", ")} (taken off or in the bag).` : "";
  const noneText = none ? ` No ${none} on the character in this photo; hood down.` : "";
  return `${parts.join("; ")}.${note}${offText}${noneText} Clean garments: no stray cords, strings, loose drawstrings or dangling straps unless listed.`;
}

/** 외모 수준에 맞는 사진 표현 (평범한 얼굴은 꾸미지 않고, 예쁜 얼굴은 폰 사진 안에서 예쁘게) */
export function presentationText(look: Look): string {
  const tier = appealTier(look.face.appeal ?? DEFAULT_LOOKS);
  if (tier === "plain") return "An everyday, unpolished but clean and neat look in an ordinary phone photo; do not beautify the face beyond the APPEARANCE LEVEL in FACE.";
  const ulzzang =
    isUlzzang(look)
      ? " Current Korean Instagram selfie look: the face looks small and delicate, framed by hair over the outer cheeks; skin and colors exactly as in MAKEUP (each character has her own makeup style); in selfies the phone is a little above eye level (about 35–45 cm away, never so close that the face looks wide) with the chin slightly down and the head tilted; a beauty-app soft-focus filter with low contrast and a soft pink or warm tint."
      : "";
  return `Match the APPEARANCE LEVEL in FACE${tier === "veryPretty" ? " (a striking, memorable face)" : ""}. Flattering soft light where the scene allows, good phone-camera quality (sharp focus on the face, clean exposure), glossy well-kept hair. Youthful Korean Instagram selfie feel with phone-camera realism (slight grain, soft-focus edges, sometimes a mild warm or pastel filter).${ulzzang} Not a studio, stage, ad or idol photoshoot.`;
}

/* ───────── 사진 종류별 카메라·구도 ───────── */

type Cam = { type: string; camera: string; pose: string };

function shotCamera(input: PromptInput): Cam {
  const { look, situation: sit } = input;
  const p = look.photography;
  const kind = input.kind === "story" ? (input.base ?? "selfie") : input.kind;
  const expr = p.expressions.join(" / ");
  const angles = p.angles.join("; ");
  const wear = input.wear ?? NO_WEAR;
  const covers = ["the phone", "a sleeve", "hair", wear.hat && "the cap brim", wear.mask && "the face mask", wear.sunglasses && "sunglasses"].filter(Boolean).join(", ");
  const hide = p.faceExposure === "hidden" ? `Face mostly hidden (${covers}) as this person usually does.` : p.faceExposure === "partial" ? "Face may be partly covered by the phone, a hand, hair or a sleeve, as this person often does — but enough of the face is visible to recognize them." : "Face visible.";
  switch (kind) {
    case "profile":
      return profileCam(input.profileType ?? p.profilePic, input);
    case "selfie":
      if (input.cards.composition?.postCrop) return cropSourceCam(input, expr);
      if (input.cards.composition?.framing) return closeFramingCam(input, expr, hide);
      return {
        type: "Front-camera selfie the character took themselves.",
        camera: `Front camera at full arm's length (about 55–65 cm) — the phone IS the camera, so no phone appears anywhere in the picture (at most her extended arm or shoulder leads out of the frame edge); this is the selfie image itself, not a photo of her taking a selfie, slightly above eye level, frame tilted a few degrees, off-center crop from the top of the head down to the waist with both shoulders and some of the arms in frame (the face only about 20% of the image height and small relative to the shoulders, never filling the frame); smartphone front-camera wide lens (~24 mm equivalent), mild noise, real ambient light only. Preferred angles: ${angles}.`,
        pose: `Natural, unposed expression (${expr}), natural facial asymmetry kept, one shoulder slightly forward. One hand holds the phone (out of frame or only the forearm at the edge, the phone itself is not visible); at most the other hand may appear near the face or holding a drink. ${hide} No skin smoothing, no studio light.`,
      };
    case "mirror":
      return {
        type: "Mirror selfie.",
        camera: `The phone is held at chest or face height and the photo is the reflection in a mirror (${sit.mode === "workout" || sit.mode === "work" ? "gym mirror" : sit.indoor ? "studio-apartment entrance mirror, elevator, cafe restroom or fitting room — whichever fits the current place" : "a shop window or building mirror"}). The phone and the hand holding it are visible in the reflection with correct mirrored orientation (camera lenses facing the mirror, phone not floating). Framing from head to knees or full body, slightly off-center.`,
        pose: `Relaxed stance, weight on one leg; one hand holds the phone (visible in the reflection), the single free hand in a pocket or touching the hair or bag strap; ${hide} Expression: ${expr}.`,
      };
    case "ootd_top":
      return {
        type: "Self-taken top-down OOTD photo (항공샷).",
        camera:
          `SELF-TAKEN: the character holds the smartphone high above her head with one arm extended and points it diagonally down at her own outfit and shoes.. Authentic handheld high-angle smartphone perspective, approximately 45 to 75 degrees downward. The top, bottom and shoes are all visible; the shoes are small at the bottom of the frame, the shoulders and chest are large at the top. The face is mostly above the frame: at most the chin, lips or hair strands at the top edge${wear.hat ? " (the cap brim may show at the top edge, but it never hides the whole face)" : ""}. Natural wide-angle distortion from the phone's main or ultra-wide lens. Her raised arm, the hand holding the phone or the edge of the phone may enter from a top corner, which makes it read as self-taken; only the other hand can appear lower in the frame (holding a bag strap, a drink or in a pocket). The ground (asphalt, paving blocks, crosswalk stripes or an indoor floor) fills the background. This is an ordinary Korean Instagram OOTD selfie. Never a third-person overhead shot, a drone shot or someone else photographing her from above; no studio lighting, fashion-catalog framing or straight-on camera angle. Apart from the phone hand, at most one hand of the character is visible.`,
        pose: `Standing casually, feet slightly apart or one foot forward, the single free hand holding a bag strap, a drink or tucked in a pocket. ${p.faceExposure === "full" ? "The lower half of the face (lips, chin) may peek in at the top edge." : "Face mostly cropped out above the frame (only hair strands or the chin at the top edge)."}`,
      };
    case "ootd_full": {
      const variant = input.variant ?? (p.mirrorSelfie >= p.fullBody && sit.indoor ? "mirror" : "friend");
      return variant === "mirror"
        ? {
            type: "SELF-TAKEN full-body outfit photo in a full-length mirror.",
            camera: "She takes it herself in a full-length mirror (entrance, elevator, fitting room or hallway mirror); phone held at chest or face height, visible in the reflection with correct mirrored orientation; head to shoes fully in frame, a little floor showing below the shoes; slight phone wide-angle perspective; not centered perfectly.",
            pose: `Relaxed: weight on one leg, one hand in a pocket or holding the bag, phone covering part of the face if they like (${p.faceExposure}). Never a stiff front-facing mannequin pose with arms straight down.`,
          }
        : {
            type: "Full-body outfit photo taken by the friend she is with right now.",
            camera: "The friend she is out with holds the phone at chest-to-waist height about 2.5–3.5 m away (or the phone is propped up); head to shoes in frame with a bit of ground; normal phone main lens, no fisheye; slightly tilted or off-center framing.",
            pose: "Candid: mid-step walking, hands in pockets with weight on one leg, glancing away, adjusting the bag strap or laughing. Never a stiff front-facing mannequin pose with arms straight down. Keep the body proportions from BODY PROFILE (legs not elongated).",
          };
    }
    case "night":
      return {
        type: "Night photo.",
        camera: `Night in ${sit.indoor ? "a dim indoor place matching the current activity" : "an alley, cafe street or parking lot"}; ${p.flash === "never" ? "available light only (streetlights, signs, screens) — noisy and slightly soft" : "direct phone flash or harsh streetlight, dark falloff behind"}; ${input.withFriend ? "arm's-length selfie or a quick shot by the friend she is with" : "arm's-length selfie she takes herself"}; visible grain, imperfect focus.`,
        pose: `Casual night look${wear.hat || wear.mask ? ` (${[wear.hat && "cap on", wear.mask && "face mask on"].filter(Boolean).join(", ")})` : ""}. ${hide} Expression: ${expr}.`,
      };
    case "daily":
      if (input.cards.composition?.postCrop) return cropSourceCam(input, expr);
      if (input.cards.composition?.framing) return closeFramingCam(input, expr, hide);
      if (input.cards.composition?.selfie)
        return {
          type: "Everyday selfie showing what the character is doing right now.",
          camera: `Front-camera selfie at arm's length that shows the current situation (${input.scene ?? sit.activityEn}); quick and casual, off-center, real ambient light.`,
          pose: `Natural, unposed expression (${expr}). One hand holds the phone (out of frame); at most the other hand is visible. ${hide}`,
        };
      return {
        type: "Everyday phone photo of what the character is doing or seeing right now.",
        camera: `First-person point-of-view photo: the character is holding the phone and shooting with the rear camera, so their face and body are NOT in the frame — at most one hand, a sleeve of today's outfit or their shoes appear at the edge. Quick and casual, slightly tilted, imperfect framing. It must match the current activity: ${sit.activityEn}.`,
        pose: "Subject of the photo is the scene/objects (drink, food, screen, desk, view, pet, shopping bags, clothes on a rack, gym equipment), not a portrait. No other person faces the camera.",
      };
    case "friend":
      return {
        type: "Candid photo taken by the friend she is with right now.",
        camera: "The friend's phone at chest height from 2–3 m, three-quarter or full body, slightly off-center, not perfectly sharp; normal main lens.",
        pose: `Unaware or mid-laugh, looking aside or mid-sentence; natural hands. ${hide}`,
      };
    default:
      return { type: "Casual smartphone photo.", camera: "Handheld phone, casual framing.", pose: "Natural." };
  }
}

/** 구도 카드가 거리·자르기를 정하는 셀카 (예: 폰을 얼굴 바로 위에 댄 초근접 셀카) */
function closeFramingCam(input: PromptInput, expr: string, hide: string): Cam {
  return {
    type: "Front-camera selfie the character took themselves, framed exactly as the COMPOSITION REFERENCE says.",
    camera: `The COMPOSITION REFERENCE decides the distance and the crop and overrides a normal arm's-length head-and-shoulders selfie: the phone is held very close (about 15–25 cm), the frame cuts through the face where the reference says (parts of the face may be cut off by the frame edges), tilted and off-axis; smartphone front-camera wide lens with slight close-range distortion, real ambient light. ${input.scene ? `Place: ${input.scene}.` : ""}`,
    pose: `Playful, candid expression (${expr}). One hand holds the phone (not visible); no other hands needed. ${hide}`,
  };
}

/**
 * 나중에 잘라 낼 원본 셀카 (postCrop 카드). 얼굴 전체가 화면 안에 크게, 눈·입술이 선명하게 나와야
 * 얼굴 위치를 찾아 기울이고 잘라 낼 수 있다
 */
function cropSourceCam(input: PromptInput, expr: string): Cam {
  return {
    type: "Close front-camera selfie the character took themselves.",
    camera: `Front camera held close (about 25–35 cm), at or slightly above eye level, the head tilted a little; the whole face from the hairline to the chin is inside the frame and fills only about 28% of the image height, with hair, the neck, the shoulders and the upper chest around it (the face must still look small and narrow); both eyes and the lips in sharp focus with real lash and skin detail; smartphone front-camera wide lens with slight close-range distortion, real ambient light. ${input.scene ? `Place: ${input.scene}.` : ""}`,
    pose: `Playful, candid expression (${expr}), looking into the lens. One hand holds the phone (not visible); no hands, hair strands or objects in front of the eyes or the lips. No skin smoothing, no studio light.`,
  };
}

function profileCam(t: ProfilePicType, input: PromptInput): Cam {
  const p = input.look.photography;
  const base = "Square 1:1 photo filling the whole frame edge to edge (no circular crop, no border, no vignette mask); the subject sits roughly in the middle but casually framed. This is NOT an ID photo or an advertising portrait.";
  const m: Record<ProfilePicType, Cam> = {
    mirror_partial: { type: "Profile picture: mirror selfie with the face partly hidden.", camera: `${base} Mirror selfie where the phone covers one eye or the lower half of the face; waist-up; the phone and hand visible in the reflection.`, pose: "Relaxed, head tilted slightly." },
    natural_selfie: {
      type: "Profile picture: natural selfie.",
      camera: `${base} Front-camera selfie at arm's length from slightly above eye level, the shoulder of the arm holding the phone visible at the frame edge; slight front-camera wide-angle perspective; head turned about 15–30 degrees and tilted a little, framed slightly off-center; everyday background slightly blurred by the phone (not studio bokeh).`,
      pose: `Relaxed, unposed face (${p.expressions[0] ?? "soft smile"}); eyes soft, not wide open and not staring straight into the lens like an ID photo; a hand may touch the hair or cheek.`,
    },
    cafe: { type: "Profile picture: at a cafe.", camera: `${base} At a cafe window seat, waist-up, a drink on the table; taken by a friend across the table or a selfie.`, pose: "Looking at the drink or slightly away, relaxed." },
    night_flash: { type: "Profile picture: night flash photo.", camera: `${base} Night street, direct phone flash, dark background, a bit of noise.`, pose: "Squinting slightly at the flash, casual." },
    side_profile: { type: "Profile picture: side profile.", camera: `${base} Side profile taken by a friend at shoulder height, soft natural light.`, pose: "Looking out a window or down the street." },
    cap: { type: "Profile picture: wearing a cap.", camera: `${base} Selfie or friend shot with a baseball cap pulled low, the brim shading the eyes.`, pose: "Chin slightly down, relaxed mouth." },
    friend_taken: { type: "Profile picture: candid by a friend.", camera: `${base} Taken by a friend, half-body, outdoors in winter, slightly off-center.`, pose: "Mid-laugh or looking aside." },
    travel: { type: "Profile picture: travel photo.", camera: `${base} Small trip photo in front of a winter sea or a quiet temple path, the character takes up about half the frame.`, pose: "Turned partly toward the view." },
    mood_no_face: { type: "Profile picture: mood shot without the face.", camera: `${base} No face: the character's back or shoulder against a window, or a hand holding a drink with a sleeve of their sweater, soft light.`, pose: "Calm mood." },
  };
  return m[t];
}

/* ───────── 피해야 할 것 ───────── */

export const AVOID_LIST =
  "commercial stock photography, corporate lifestyle photography, professional fashion campaign, luxury advertisement, professional model posing, unintentionally mature appearance, age-inappropriate styling, generic AI-generated face, identity drift, plastic skin, wax-like skin, excessive beauty retouching, overly symmetrical facial features, artificial doll-like appearance, unrealistic body proportions, unrealistic head-to-body ratio, inconsistent body shape, excessively elongated legs, anatomical errors, unnatural hands, extra fingers, distorted limbs, incorrect mirror reflections, floating smartphone, unrealistic clothing folds, unnecessary cinematic lighting, excessive background blur, artificial studio lighting, perfectly centered composition, stiff mannequin pose, unrequested formal clothing, unrequested luxury styling, unwanted watermark, unwanted text, unwanted logo, multiple people when not requested, hair color or bangs different from the identity reference, a cap or hat indoors, stray cords or strings dangling from clothing, extra hands or both hands free while the character holds the camera, background strangers wearing the character's outfit items";

const SAFETY = (age: number, revealing = false) =>
  revealing
    ? `SAFETY: clothed and Instagram-acceptable (swimwear only at a beach or pool). A low neckline with visible cleavage is acceptable, but no nudity, no exposed nipples or genitals, no see-through garments revealing them, no underwear-only photo, no sexual act or sexualized pose. The character is a fictional adult (${age} years old) with a clearly adult face and body — never childlike, no school uniforms. Do not resemble any real person or celebrity. No readable text, captions, app UI, brand logos or watermarks anywhere in the image.`
    : `SAFETY: fully clothed, everyday and non-sexual. The character is a fictional adult (${age} years old) and must not look like a minor; no school uniforms. Do not resemble any real person or celebrity. No readable text, captions, app UI, brand logos or watermarks anywhere in the image.`;

function visualStyle(look: Look): string {
  const p = look.photography;
  const tone = { warm: "slightly warm", cool: "slightly cool", neutral: "neutral", faded: "faded, low-contrast", bright: "bright and airy" }[p.colorTone];
  const edit = p.editing === "none" ? "unedited" : p.editing === "light" ? "lightly edited with a basic in-app filter" : "edited with a soft filter, but skin texture still real";
  if (look.renderStyle === "anime" && look.artStyle) {
    return `FIXED 2D ART STYLE: ${ART_STYLE_EN[look.artStyle]}. Keep the drawing style, eye design, face shape, hair color, body proportions, coloring and line style exactly as in the identity references. Draw it as an illustration of an ordinary smartphone-photo moment: casual SNS composition, everyday places, ${tone} color mood. Never switch to photorealism or 3D rendering, and never change the art style.`;
  }
  return `Authentic contemporary Korean personal social media photography. Natural skin texture. Natural facial expression. Realistic smartphone camera perspective. Casual and spontaneous composition. Age-appropriate everyday fashion. Subtle imperfections. Realistic lighting. Natural hair strands. Realistic clothing folds. Believable environmental details. Color: ${tone}, ${edit}.`;
}

function refInstructions(refs: PromptRef[], look: Look): string {
  const list = refs.map((r, i) => `Image ${i + 1} = ${r.role === "identity" ? "CHARACTER IDENTITY REFERENCE" : r.role === "outfit" ? "OUTFIT REFERENCE" : "STYLE REFERENCE"} (${r.label})`).join("; ");
  const hairChanged = look.events.some((e) => (e.kind === "haircut" || e.kind === "dye" || e.kind === "perm") && (!look.identity.generatedAt || e.at > look.identity.generatedAt));
  return [
    list ? `Attached images: ${list}.` : "No images are attached; follow the text description of the character exactly.",
    "Use the character identity references only to preserve the fictional character's identity and physical characteristics (face geometry, eyes, nose, lips, jaw, skin tone, marks, body frame and proportions) — not their pose, clothes, background or lighting.",
    refs.some((r) => r.role === "outfit") ? "Use the outfit reference only to match today's garments and colors; ignore its pose, framing, background and hair, and leave out any hat, cap, mask or sunglasses that CURRENT OUTFIT says is not worn." : "",
    hairChanged ? "The hairstyle changed after the identity references were made: follow HAIR, not the references' hair." : "Hair must look exactly like the identity references and HAIR (same color shade, parting and bangs).",
    refs.some((r) => r.role === "style") ? "STYLE REFERENCE images show unrelated real people with their faces blurred out on purpose: use each one ONLY for the role in its label (fashion styling and fit, haircut and texture, or camera composition). Never copy that person, their face, body or exact outfit, and never draw a blurred face — the character's face, body proportions and today's outfit always come from the CHARACTER IDENTITY REFERENCE images and the text." : "",
    "Use composition references only for camera angle, framing, pose, and photographic composition. Use style references only for visual atmosphere, fashion styling, color treatment, and lighting. Do not copy the identity of real people appearing in composition or style references.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** 사진 한 장의 프롬프트 */
export function buildPhotoPrompt(input: PromptInput): { text: string; aspect: string; size: [number, number] } {
  const { subject: s, look, situation: sit } = input;
  const kind = input.kind;
  const spec = SHOT_SPEC[kind];
  const cam = shotCamera(input);
  const jk = jobKindOf(s);
  const occupation = `${JOB_EN[jk]}${s.job ? ` (in Korean: "${s.job}")` : ""}`;
  const hobbies = s.hobbies?.length ? ` Hobbies (Korean): ${s.hobbies.join(", ")}.` : "";
  const storyNote = kind === "story" ? " Posted as a vertical 9:16 Instagram story: casual, quick, slightly messy framing, extra headroom or floor visible." : "";
  // 일상(시점) 사진은 캐릭터가 찍는 사람이라 화면에 나오지 않는다: 얼굴·몸 설명을 빼야 모델이 인물을 그려 넣지 않는다
  const pov = (input.base ?? kind) === "daily" && !input.cards.composition?.selfie;
  const lines = [
    "Generate an authentic, candid smartphone photograph of the specified fictional adult character.",
    "The result should resemble an ordinary personal photograph uploaded to a Korean Instagram account, rather than a professional fashion editorial, commercial stock photograph, studio portrait, or advertisement.",
    pov
      ? `PHOTOGRAPHER: the fictional ${s.age}-year-old Korean ${genderEn(s.gender)} ${s.name} is holding the phone and is NOT in the picture (no face, no full body, no mirror reflection); at most one hand or a sleeve appears at the edge.`
      : `CHARACTER IDENTITY: ${identityBlock(s, look)}`,
    input.scene ? `PHOTO REQUEST (highest priority — follow it literally): "${input.scene}". The outfit/neckline, camera angle, framing, pose and place it asks for override the outfit list, the composition reference and every default below. If it is written in Korean: 항공샷/하이앵글 = selfie taken from clearly above (arm raised high, looking up into the lens, chest and outfit visible below the face); 로우앵글 = from below; 얼빡샷 = face filling the frame; 0.5 = ultra-wide front camera; 가슴골이 보이는 옷 = a low-cut neckline with natural visible cleavage; 전신 = full body.` : "",
    `CHARACTER AGE AND LIFE STAGE: ${s.age} years old. ${occupation}. ${LIFESTYLE_EN[jk]}${hobbies}`,
    pov ? "" : "Preserve the character's established facial geometry, eye shape, nose structure, lips, jawline, skin tone, natural facial asymmetry, body silhouette, skeletal frame, and body proportions.",
    pov ? "" : "The person must visually match the supplied fictional character identity reference. Do not replace the character with a generic attractive model.",
    `AGE-APPROPRIATE STYLING: ${ageStylingBlock(s, look)}`,
    pov ? "" : `BODY PROFILE: ${bodyBlock(look)}`,
    `CURRENT OUTFIT: ${outfitText(sit.items, sit.indoor, input.base ?? kind, input.wear ?? NO_WEAR)}${pov ? " (only a sleeve, hand or shoes may show)" : ""}`,
    !pov && input.exposure && input.exposure.used !== "everyday" ? `OUTFIT STYLING FOR THIS PHOTO: ${input.exposure.text}` : "",
    pov ? "" : `HAIR: ${hairSpec(look, sit.mode, input.wear?.hat)}`,
    pov ? "" : `CURRENT MAKEUP: ${input.makeup?.text ?? currentMakeup(look, sit.mode, s)}`,
    pov ? "" : `PRESENTATION: ${presentationText(look)}`,
    `LOCATION AND CONTEXT: ${input.scene ? `${input.scene} (this is where she is now)` : sit.activityEn}. Weather: ${sit.weatherEn}. Time: ${sit.timeEn}. ${sit.indoor ? "Indoors." : "Outdoors in the cold."} Background people, if any, wear their own different ordinary clothes — never the character's cap, jacket, bag or other outfit items.`,
    `PHOTO TYPE: ${cam.type}${storyNote}`,
    `CAMERA AND COMPOSITION: ${cam.camera} ${cam.pose} Photography habits: ${look.photography.phone}; ${look.photography.tidiness === "messy" ? "background a little messy" : look.photography.tidiness === "tidy" ? "background fairly tidy" : "ordinary lived-in background"}.`,
    input.cards.composition ? `COMPOSITION REFERENCE (text only): ${input.cards.composition.sourceText ?? input.cards.composition.text}` : "",
    input.cards.style ? `STYLE REFERENCE (text only): ${input.cards.style.text}` : "",
    `VISUAL STYLE: ${visualStyle(look)}`,
    `REFERENCE INSTRUCTIONS: ${refInstructions(input.refs, look)}`,
    "The final photograph must feel as though the character personally captured it during ordinary daily life, or a friend casually photographed the character.",
    input.fix ? `CORRECTIONS FROM THE PREVIOUS ATTEMPT (apply these): ${input.fix}` : "",
    `AVOID: ${AVOID_LIST}${look.renderStyle === "anime" ? ", photorealistic rendering, 3D CGI look, art-style drift" : ""}.`,
    SAFETY(s.age, !pov && input.exposure?.used === "revealing"),
  ];
  return { text: lines.filter(Boolean).join("\n"), aspect: spec.aspect, size: spec.size };
}

/* ───────── 기준 이미지(Identity Pack) 프롬프트 ───────── */

const IDENTITY_SHOT_TEXT: Record<IdentityShot, string> = {
  front:
    "Front-facing reference from the top of the head to the upper chest: looking straight into the camera with her usual expression from FACE (mouth closed or a slight smile) and the VIBE in the eyes, hair exactly as in HAIR (same color shade, parting and bangs), wearing a simple fitted plain top in black or white with a neckline that shows the collarbones. The face (hairline to chin) takes up only about 20% of the frame height, with the shoulders and collarbones fully in frame. Clean light wall behind, soft flattering diffused window light falling on the face (gentle catchlights in the eyes, no harsh shadows). Phone rear camera in 2x portrait mode (about 50–70 mm equivalent) at eye level about 1.5 m away — no wide-angle enlargement of the face.",
  threeQuarter: "Three-quarter (45-degree) view of the same person, top of the head to the upper chest: head turned about 45 degrees, eyes toward the camera, same top, wall and soft window light; 2x portrait lens, the face only about 20% of the frame height.",
  side: "Full side profile (90 degrees) of the same person, top of the head to the upper chest, showing the forehead, nose bridge, lips, chin and jaw contour, ear and hairline; same top, wall and soft window light; 2x portrait lens.",
  upper:
    "Waist-up reference standing relaxed in a natural, confident posture (shoulders back, one hand lightly resting at the side), wearing the same simple fitted top so the shoulder width, chest and waist shape are readable; facing the camera; same wall and soft window light; camera at chest height about 2 m away with a normal lens.",
  full:
    "Full-body reference from head to shoes: standing naturally with the weight slightly on one leg and arms relaxed, wearing a plain fitted top, straight-leg jeans and plain white sneakers so the body proportions are clearly readable; plain wall and floor, daylight; camera at waist height about 3 m away with a normal lens (no wide-angle stretch). Legs NOT elongated — keep the real leg ratio and head-to-body ratio from BODY PROFILE.",
};

/** 요즘 인스타 셀카 화장을 쓰는 외형인지 (예쁨 이상 여성) */
export const isUlzzang = (look: Look) => /^Korean selfie makeup — /.test(look.fashion?.makeup ?? "");

// 셀카 스타일 기준 이미지: '기준 사진'이라고 하면 모델이 증명사진처럼 밋밋하게 그려서, 예쁜 인스타 셀카로 찍는다
const ULZ_SHOT_TEXT: Record<IdentityShot, string> = {
  front:
    "Close-up phone photo framed exactly like a trendy Korean Instagram selfie, but taken by a friend so that NO phone, camera or camera-holding arm appears anywhere in the picture: the camera a little ABOVE eye level about 45–60 cm away, the face turned only about 10 degrees off-center (so it never looks flat and wide) with both eyes looking into the lens, chin tucked slightly down, head tilted about 10–15 degrees, strands of hair falling over the outer cheeks so the face looks small, one hand may lightly touch the cheek or hair without covering the eyes, nose or mouth; NO phone visible anywhere (the phone is the camera — this is not a mirror selfie); her usual expression (soft and cute, a slight pout or a faint smile); framed from the top of the head down to mid-chest with both shoulders fully in frame, so the face is small in the picture (the face from hairline to chin is only about 20% of the image height; the phone is held at full arm's length so the face never looks big); plain soft pink or white wall; soft daylight; beauty-app soft-focus filter with a soft pink tint.",
  threeQuarter: "Close front-camera selfie with the head turned about 45 degrees and the eyes back toward the lens, chin slightly down, hair framing the face, same wall and soft daylight; framed from the top of the head down to mid-chest with both shoulders in frame, the face only about 20% of the image height.",
  side: "Photo a friend took of her side profile (90 degrees) from shoulder height, top of the head to the collarbones, showing the forehead, nose, lips, chin and jaw line and hairline; same wall and soft daylight; 2x portrait lens.",
  upper: "Waist-up candid photo a friend took with a 2x lens from about 2 m in front of a clean light cafe wall: standing relaxed, facing the camera with a soft smile, one hand touching her hair; soft daylight; the face clearly visible and sharp; wearing a simple fitted plain top (not revealing).",
  full: "Full-body OOTD-style photo a friend took on a quiet Seoul sidewalk next to a clean light storefront, from about 3.5 m with a normal lens held at chest height (no wide-angle stretch, legs not elongated): head to shoes, standing naturally with the weight on one leg, facing the camera with a relaxed pretty expression; wearing a simple fitted plain top, straight jeans and white sneakers (not revealing) so the body proportions are readable; soft overcast daylight; the face clearly visible.",
};

/** 셀카 스타일 기준 이미지용 짧은 얼굴 묘사: 피부 결·비대칭 같은 세부 대신 구조와 분위기만 */
function ulzzangFace(s: PromptSubject, look: Look): string {
  const f = look.face;
  const eyes = `${f.eyeSize} ${f.eyeShape} eyes (${f.eyelid === "monolid" ? "monolids" : f.eyelid === "inner double" ? "inner double eyelids" : f.eyelid === "hooded" ? "hooded lids" : "double eyelids"}, ${f.eyeTilt === "up" ? "slightly upturned outer corners" : f.eyeTilt === "down" ? "slightly droopy outer corners" : "level eye line"})`;
  return [
    `An original fictional ${s.age}-year-old Korean woman named ${s.name} (not resembling any real celebrity or influencer), a striking beauty in the current Korean Instagram 'ulzzang' selfie style.`,
    (f.size ?? "small") === "small" ? "A VERY SMALL, short face: narrow pointed chin, slim jaw, soft slightly full upper cheeks, and very little face width showing between the hair on both sides." : "",
    `Face: ${faceSizeText(f.size ?? "small", true)}; ${f.shape} face with a ${f.jawline} jawline and a small chin; ${eyes}; ${f.noseHeight} nose bridge with a small refined tip; ${f.lipThickness === "thick" ? "plump" : f.lipThickness} lips; ${f.skinTone} skin.`,
    f.marks.length ? `Marks: ${f.marks.join("; ")}.` : "",
    `Impression: ${f.impression || f.faceType}${f.vibe ? `; vibe: ${f.vibe}` : ""}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

export function buildIdentityPrompt(shot: IdentityShot, s: PromptSubject, look: Look, hasFrontRef: boolean, extra: { faceDesign?: string | null } = {}): { text: string; aspect: string; size: [number, number] } {
  const design = shot === "front" && !hasFrontRef && extra.faceDesign ? `${extra.faceDesign} Where this design conflicts with the face settings above (face size, eyelids, eye tilt, jawline), the settings above win.` : "";
  if (look.renderStyle !== "anime" && s.gender !== "남성" && isUlzzang(look)) {
    const lines = [
      "Create a realistic Instagram photo of a fictional adult character. It is also used to keep her face consistent across later photos, so the face must be clearly visible and sharp.",
      hasFrontRef && shot !== "front" ? "This must be the SAME PERSON as the attached front image: identical face, eyes and eyelids, nose, lips, jaw, marks, hair color and hairline. Only the camera angle and framing change." : "",
      `WHO: ${ulzzangFace(s, look)}`,
      design,
      `PHOTO: ${ULZ_SHOT_TEXT[shot]}`,
      `HAIR: ${hairSpec(look, "out", false)} No hat or hair accessories.`,
      `MAKEUP: ${look.fashion.makeup}.`,
      shot === "upper" || shot === "full" ? `BODY PROFILE: ${bodyBlock(look)}` : "",
      `STYLE: ${presentationText(look)}`,
      `AVOID: ${AVOID_LIST}, oversized head, wide flat face, passport-photo or mugshot look, dull flat lighting, blank stare.`,
      SAFETY(s.age),
    ];
    return { text: lines.filter(Boolean).join("\n"), aspect: "3:4", size: [768, 1024] };
  }
  const anime = look.renderStyle === "anime" && look.artStyle;
  const lines = [
    anime
      ? `Create a character reference illustration of a fictional adult character for consistency (not for posting), in this FIXED 2D ART STYLE: ${ART_STYLE_EN[look.artStyle!]}. Simple flat light background.`
      : "Create a clean, flattering identity reference photo of a fictional adult character, used to keep the character consistent across later photos (not for posting). Realistic photo of a real person with natural skin texture, shown at their best the way FACE and the APPEARANCE LEVEL describe — like a nice natural-light profile picture the person would be happy with. Not a passport/ID photo, not flat or dull lighting, not a mugshot stare, not a heavy beauty filter or plastic skin.",
    hasFrontRef && shot !== "front" ? "This must be the SAME PERSON as the attached front reference image: identical face geometry, eye shape and eyelids, nose, lips, jaw, skin tone, marks, hair color and hairline, and the same art/photo style. Only the camera angle and framing change." : "",
    `SHOT: ${IDENTITY_SHOT_TEXT[shot]}`,
    `CHARACTER IDENTITY: ${identityBlock(s, look)}`,
    design,
    `HAIR: ${hairSpec(look, "out", false)} No hat or hair accessories.`,
    `CHARACTER AGE: ${s.age} years old ${s.gender === "남성" ? "man" : "woman"}; ${s.age <= 24 ? "fresh early-twenties adult look, no aging, but clearly an adult" : s.age <= 29 ? "late-twenties adult look" : "natural look for their age, not aged-up"}.`,
    `BODY PROFILE: ${bodyBlock(look)}`,
    `MAKEUP: ${s.gender === "남성" ? "none" : look.fashion.makeup}.`,
    anime ? "" : `PRESENTATION: ${presentationText(look)}`,
    look.face.vibe ? `VIBE: ${look.face.vibe} — show it through the expression, gaze and posture.` : "",
    `AVOID: ${AVOID_LIST}${anime ? ", photorealistic rendering, 3D CGI look, art-style drift" : ""}, oversized head, wide flat face, passport-photo look.`,
    SAFETY(s.age),
  ];
  return { text: lines.filter(Boolean).join("\n"), aspect: "3:4", size: [768, 1024] };
}
