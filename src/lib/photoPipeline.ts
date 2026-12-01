import "server-only";
import sharp from "sharp";
import { loadImage, saveAvatar, savePublicImage } from "./avatar";
import type { Character } from "./characters";
import { todayKST } from "./events";
import { generateIdentityShot, startIdentityJob, subjectOf, type IdentitySubject } from "./identity";
import { generateImage, getImageModel, inlineWebp, isSafetyRefusal, type ImagePriority } from "./imageQueue";
import { pickStyleRefs } from "./styleRefs";
import { DEFAULT_LOOKS, appealText, generateLook } from "./lookGen";
import { getLook, updateLook } from "./lookStore";
import { IDENTITY_SHOTS, type IdentityShot, type Look, type LookBasics, type ProfilePicType, type QaResult, type ShotKind } from "./lookTypes";
import { chooseOutfit, situationAt, weatherFor, type Mode, type Slot } from "./outfit";
import { findOutfitRef, findReusable, readMeta, saveMeta, type PhotoMeta, type PhotoPurpose } from "./photoMeta";
import {
  buildPhotoPrompt,
  decideExposure,
  decideMakeup,
  decideWear,
  hairCheckText,
  identityShotsFor,
  occasionOf,
  tamerExposure,
  wornItems,
  type PromptRef,
  type PromptSituation,
  type Wear,
} from "./photoPrompt";
import { checkPhoto, qaRank } from "./photoQA";
import { applyPostCrop } from "./postCrop";
import { CARD_ALLOW, chooseCards, type RefTag } from "./references";

// 사진 파이프라인:
//   상황(일정·날씨·오늘 옷) → 사진 종류 → 기준 이미지·옷 참고 이미지 고르기 → 구도·분위기 카드 → 프롬프트
//   → Vertex Gemini 이미지 → 품질 검사 → (낮으면) 고칠 점을 붙여 제한된 횟수만 다시 생성 → 가장 좋은 장 저장 + 메타데이터

const maxRetries = () => Math.max(0, Math.min(3, Number(process.env.IMAGE_MAX_RETRIES ?? 1)));
const qaOn = () => process.env.IMAGE_QA !== "off";

export type TakePhotoInput = {
  kind: ShotKind;
  /** 스토리일 때 구도 (기본: 지금 하는 일에 맞춰 고름) */
  base?: Exclude<ShotKind, "story">;
  scene?: string;
  purpose: PhotoPurpose;
  date?: string;
  slot?: Slot;
  mode?: Mode;
  /** 같은 옷·같은 종류의 최근 사진이 있으면 다시 쓴다 */
  allowReuse?: boolean;
  variant?: "mirror" | "friend";
  profileType?: ProfilePicType;
  /** DM 호감도 (구도 카드·쌩얼·노출 정도를 정할 때. 모르면 낮은 쪽으로) */
  affinity?: number;
  /** 이 구도 카드를 쓴다 (개발자 미리보기용) */
  card?: string;
  /** 저장 위치 (기본: .data/avatars) */
  save?: (buf: Buffer) => Promise<string>;
};

export type TakePhotoResult = { url: string; meta: PhotoMeta; reused: boolean };

type Target = {
  subject: IdentitySubject;
  look: Look;
  situation: PromptSituation & { outfitKey?: string; date: string; slot: string; activityKey: string };
  /** 기준 이미지가 없을 때 쓰는 예전 프로필 이미지 */
  fallbackImage?: string | null;
  /** 요청한 장면 (영어) */
  scene?: string;
};

/* ───────── 참고 이미지 ───────── */

async function identityRefs(t: Target, kind: ShotKind, opts: { base?: ShotKind; profileType?: ProfilePicType; variant?: "mirror" | "friend" }) {
  const want = identityShotsFor(kind, opts);
  const refs: { role: "identity"; label: string; url: string; bytes: Buffer }[] = [];
  for (const shot of want) {
    const url = t.look.identity[shot];
    const bytes = url ? await loadImage(url) : null;
    if (url && bytes) refs.push({ role: "identity", label: `${shot} view`, url, bytes });
    if (refs.length >= 2) break;
  }
  // 원하는 각도가 없으면 있는 기준 이미지 아무거나, 그것도 없으면 예전 프로필 사진
  if (!refs.length && want.length) {
    for (const shot of IDENTITY_SHOTS) {
      const url = t.look.identity[shot];
      const bytes = url ? await loadImage(url) : null;
      if (url && bytes) {
        refs.push({ role: "identity", label: `${shot} view`, url, bytes });
        break;
      }
    }
    if (!refs.length && t.fallbackImage) {
      const bytes = await loadImage(t.fallbackImage);
      if (bytes) refs.push({ role: "identity", label: "current profile picture (identity only)", url: t.fallbackImage, bytes });
    }
  }
  return refs;
}

/* ───────── 친구·장면 ───────── */

const FRIEND_RE = /\b(friends?|together|with (her|his|my) (boyfriend|girlfriend|partner)|on a date|date night|classmates?|bandmates?|teammates?)\b|친구|함께|데이트|동기|언니|오빠|누나/i;

/** 지금 친구(또는 데이트 상대)와 같이 있는지. 친구가 찍어 주는 사진은 이때만 쓴다 */
/** 요청 문구에 구도가 적혀 있으면 그 구도 카드를 쓴다 (랜덤 구도가 요청을 덮지 않게) */
const SCENE_CARDS: [RegExp, string][] = [
  [/항공샷|하이\s?앵글|위에서\s?(찍|내려)|high[- ]angle|from above/i, "high-angle-selfie"],
  [/0\.5|광각|ultra[- ]?wide/i, "wide-05x-selfie"],
  [/얼빡|반쪽\s?얼굴|half[- ]face/i, "half-face-crop"],
  [/로우\s?앵글|아래에서\s?찍|low[- ]angle/i, "low-angle-closeup"],
  [/엘(리)?베(이터)?\s?거울|elevator mirror/i, "elevator-mirror"],
  [/인생\s?네컷|네컷|photo ?booth/i, "photobooth-4cut"],
  [/디카|똑딱이|digicam/i, "digicam-flash"],
];
function cardFromScene(scene: string | undefined, shot: string): string | undefined {
  if (!scene) return undefined;
  const hit = SCENE_CARDS.find(([re]) => re.test(scene));
  if (!hit) return undefined;
  // 셀카 구도를 거울·친구 사진 요청에 억지로 붙이지 않는다
  if (hit[1].includes("mirror") ? shot !== "mirror" : shot === "mirror" || shot === "friend") return undefined;
  return hit[1];
}

/** 이미지 우선순위: DM 사진 1 · 프로필 2 · 피드·스토리 4 · 그 밖 5 (기준 이미지는 identity.ts에서 2~3) */
function priorityOf(purpose: string | undefined): ImagePriority {
  return purpose === "dm" ? 1 : purpose === "profile" ? 2 : purpose === "feed" || purpose === "story" ? 4 : 5;
}

export function isWithFriend(scene: string | undefined, activity: { activityEn: string; activityKo: string }): boolean {
  return FRIEND_RE.test(`${scene ?? ""} ${activity.activityEn} ${activity.activityKo}`);
}

/** 장면 글에서 장소 태그를 뽑는다 (구도 카드 고를 때) */
function sceneTags(scene?: string): RefTag[] {
  if (!scene) return [];
  const s = scene.toLowerCase();
  const t: RefTag[] = [];
  if (/\b(car|taxi|back seat|passenger seat|road trip|drive)\b/.test(s)) t.push("car");
  if (/\b(cafe|coffee|dessert|cake|bakery)\b|카페/.test(s)) t.push("cafe", "food");
  if (/\b(restaurant|dinner|lunch|meal|food)\b/.test(s)) t.push("food");
  if (/\b(salon|hair appointment|hairdresser)\b|미용실/.test(s)) t.push("salon");
  if (/\b(bed|pillow|bedroom|at home|my room|her room|couch|sofa|living room|studio apartment)\b/.test(s)) t.push("home");
  if (/\b(shop|store|shopping|fitting room|mall)\b/.test(s)) t.push("shop");
  if (/\b(gym|workout)\b/.test(s)) t.push("gym");
  if (/\b(subway|bus|train)\b/.test(s)) t.push("transit");
  return t;
}

/** 장면 글로 실내/실외를 다시 정한다 (모르면 그대로) */
function sceneIndoor(scene: string | undefined, fallback: boolean): boolean {
  if (!scene) return fallback;
  const s = scene.toLowerCase();
  if (/\b(street|sidewalk|outdoors?|outside|park|crosswalk|beach|alley|parking lot|road|riverside)\b/.test(s) && !/\b(car|taxi)\b/.test(s)) return false;
  if (/\b(cafe|room|home|bed|car|taxi|salon|store|shop|library|restaurant|indoors?|inside|elevator|restroom|gym|office|class|mall|subway|bus)\b/.test(s)) return true;
  return fallback;
}

function tagsFor(t: Target, kind: ShotKind, wear: Wear): RefTag[] {
  const s = t.situation;
  const tags: RefTag[] = [s.indoor ? "indoor" : "outdoor", /night|evening|after midnight/.test(s.timeEn) ? "night" : "day", "winter"];
  // 장면이 있으면 장소 태그는 장면에서만 (일정상 집인데 장면이 바면 침대 구도가 나오지 않게)
  const k = t.scene ? "" : s.activityKey;
  if (["home", "sleep", "drawing", "lpHome", "football", "catsHome", "mealPrep", "cooking", "homeDesk"].includes(k)) tags.push("home");
  if (["commute"].includes(k)) tags.push("transit");
  if (["lecture", "library", "studio"].includes(k)) tags.push("campus", "desk");
  if (["campusCafe", "cafeSolo", "cafeWork"].includes(k)) tags.push("cafe");
  if (["cafeWork", "gymPt", "gymCounter", "office", "publisher"].includes(k)) tags.push("work");
  if (["gymPt", "gymWorkout", "gymCounter", "run"].includes(k)) tags.push("gym");
  if (k === "pcbang") tags.push("pcbang");
  if (["shopping", "thrift"].includes(k)) tags.push("shop");
  if (["lunch", "gukbap", "friends"].includes(k)) tags.push("food");
  if (["drawing", "homeDesk", "office", "publisher"].includes(k)) tags.push("desk");
  if (t.look.photography.subjects.includes("pets") && ["home", "catsHome", "sleep"].includes(k)) tags.push("pets");
  // 모자·마스크는 이번 사진에서 쓸 때만 그런 구도 카드를 고른다
  if (wear.hat && t.situation.items.some((i) => i.category === "hat" && /cap/.test(i.name))) tags.push("cap");
  if (wear.mask) tags.push("mask");
  const p = t.look.photography;
  tags.push(p.faceExposure === "full" ? "faceVisible" : "faceHidden");
  if (kind === "night") tags.push("night");
  tags.push(...sceneTags(t.scene));
  return [...new Set(tags)];
}

/** 스토리 구도: 지금 하는 일과 습관에 맞게 */
function storyBase(t: Target): Exclude<ShotKind, "story"> {
  const p = t.look.photography;
  const k = t.situation.activityKey;
  if (["pcbang", "cafeWork", "gymPt", "office", "publisher", "lunch", "gukbap", "commute", "drawing", "catsHome"].includes(k)) return "daily";
  if (p.topDown >= 60 && !t.situation.indoor) return "ootd_top";
  if (p.mirrorSelfie >= 60 && t.situation.indoor) return "mirror";
  return p.frontCamera >= 55 ? "selfie" : "daily";
}

const isNight = (t: Target) => /night|evening|after midnight/.test(t.situation.timeEn);

/** 누가 폰을 들고 있는지에 따라 보일 수 있는 손 (품질 검사용). 친구가 찍거나 시점 사진이면 없음 */
function handRuleFor(shot: ShotKind, opts: { variant?: "mirror" | "friend"; profileType?: ProfilePicType }): string | undefined {
  const selfie = "Front-camera selfie: one of the character's hands holds the phone (out of frame or only the forearm at the edge; the phone itself is not visible), so at most ONE other hand may be visible. ARM SIDES: the phone arm comes from ONE shoulder toward the lens; any other visible hand (V-sign, touching hair or cheek) is the OTHER arm from the OPPOSITE shoulder. Never two arms or hands on the same side of the body, never more than two arms in total.";
  const mirror = "Mirror selfie: one hand holds the phone, which is visible in the reflection; at most ONE other free hand may be visible, belonging to the opposite arm. Never more than two arms.";
  if (shot === "selfie") return selfie;
  if (shot === "mirror" || (shot === "ootd_full" && opts.variant === "mirror")) return mirror;
  if (shot === "ootd_top")
    return "Self-taken top-down outfit shot: one arm is raised above the head holding the phone (that arm, hand or the phone edge may show at a top corner), so at most ONE other hand of the character may be visible lower in the frame. The camera looks down at about 45–75 degrees from above the head (shoulders large at the top, shoes small at the bottom).";
  if (shot === "profile") return opts.profileType === "natural_selfie" ? selfie : opts.profileType === "mirror_partial" ? mirror : undefined;
  return undefined;
}

/** 누가 찍었어야 하는지 (품질 검사: 스스로 찍은 사진이 남이 찍은 것처럼 나오면 안 된다) */
function cameraHolderFor(shot: ShotKind, opts: { variant?: "mirror" | "friend"; profileType?: ProfilePicType; selfieCard: boolean; withFriend: boolean }): string | undefined {
  const front = "SELF-TAKEN by the character with the front camera at arm's length (not taken by anyone else).";
  const mirror = "SELF-TAKEN by the character in a mirror: she holds the phone and it is visible in the reflection.";
  if (shot === "selfie" || (shot === "daily" && opts.selfieCard)) return front;
  if (shot === "night") return opts.withFriend ? undefined : front;
  if (shot === "mirror" || (shot === "ootd_full" && opts.variant === "mirror")) return mirror;
  if (shot === "ootd_top") return "SELF-TAKEN by the character: her own raised arm holds the phone high above her head, angled down at her outfit. It must NOT look like a third person, tripod or drone photographing her from above.";
  if (shot === "friend" || (shot === "ootd_full" && opts.variant === "friend")) return "Taken by the FRIEND she is with, from about 2–3 m away (the character is not holding the phone).";
  if (shot === "daily") return "First-person POV by the character: she holds the phone and is not in the picture (except maybe a hand or sleeve).";
  if (shot === "profile") return opts.profileType === "natural_selfie" ? front : opts.profileType === "mirror_partial" ? mirror : undefined;
  return undefined;
}

/* ───────── 핵심 ───────── */

type Rendered = {
  bytes: Buffer;
  /** 잘라 낸 사진이면 품질 검사를 한 원본 (따로 저장해 meta.postCrop.sourceUrl에 넣는다) */
  source?: Buffer;
  meta: Omit<PhotoMeta, "id" | "createdAt" | "url">;
};

async function render(target: Target, input: TakePhotoInput): Promise<Rendered> {
  let t = target;
  const kind = input.kind;
  const base = kind === "story" ? (input.base ?? storyBase(t)) : undefined;
  const shot = base ?? kind;
  const p = t.look.photography;
  // 장면이 있으면 장면이 실내인지 다시 본다
  if (input.scene) t = { ...t, scene: input.scene, situation: { ...t.situation, indoor: sceneIndoor(input.scene, t.situation.indoor) } };
  // 친구가 찍어 주는 사진은 지금 친구와 같이 있을 때만. 전신 OOTD 기본은 스스로 찍는 전신 거울 셀카
  const withFriend = isWithFriend(input.scene, t.situation);
  const variant = shot === "ootd_full" ? (withFriend && input.variant !== "mirror" ? "friend" : "mirror") : input.variant;
  const opts = { base, profileType: input.profileType ?? (kind === "profile" ? p.profilePic : undefined), variant };
  // 항공샷·친구가 찍는 전신은 보통 가게·건물 바로 밖 길에서 찍는다 (밖이니 아우터를 입는다)
  if ((shot === "ootd_top" || shot === "friend" || (shot === "ootd_full" && variant === "friend")) && t.situation.indoor && t.situation.mode === "out" && !input.scene) {
    t = { ...t, situation: { ...t.situation, indoor: false, activityEn: `on the sidewalk right outside, on the way (${t.situation.activityEn})` } };
  }
  const seed = `${t.subject.id}:${kind}:${t.situation.date}:${t.situation.slot}:${Date.now()}`;
  // 모자·마스크·선글라스는 사진마다 정한다 (실내에서는 벗고, 밖에서도 가끔만)
  const wearFor = (x: Target) =>
    decideWear({ kind, base, profileType: opts.profileType, look: x.look, items: x.situation.items, indoor: x.situation.indoor, night: isNight(x) || kind === "night", transit: x.situation.activityKey === "commute", seed });
  let wear = wearFor(t);
  const allow = shot === "profile" ? CARD_ALLOW[opts.profileType ?? ""] : shot === "ootd_full" ? CARD_ALLOW[`ootd_full:${variant}`] : undefined;
  const cards = chooseCards({ kind: shot, tags: tagsFor(t, shot, wear), look: t.look, seed, allow, affinity: input.affinity, gender: t.subject.gender, force: input.card ?? cardFromScene(input.scene, shot) });
  // 일상 사진이라도 셀카형 구도(차 안·디저트 윙크)면 얼굴이 나오는 셀카로 찍는다
  const selfieCard = shot === "daily" && !!cards.composition?.selfie;
  // 거울 셀카는 구도 카드가 정한 거울 앞에서 찍는다 (도서관 책상 + 엘리베이터 거울이 섞이지 않게)
  const mirrorShot = shot === "mirror" || (shot === "ootd_full" && variant === "mirror");
  if (mirrorShot && cards.composition?.place && !input.scene) {
    t = { ...t, situation: { ...t.situation, indoor: true, activityEn: `${cards.composition.place} — a quick mirror photo on a short break (otherwise: ${t.situation.activityEn}); only this mirror spot is visible` } };
    wear = wearFor(t);
  }
  const { worn, off } = wornItems(t.situation.items, wear);
  const handRule = handRuleFor(selfieCard ? "selfie" : shot, opts);
  const cameraHolder = cameraHolderFor(shot, { ...opts, selfieCard, withFriend });
  const faceShown = shot !== "daily" || selfieCard;

  // 화장·옷차림: 집인지(쌩얼은 집 + 호감도 60 이상일 때만), 외출 정도, 노출 성향으로 정한다
  const homeNow = input.scene ? sceneTags(input.scene).includes("home") : t.situation.mode === "home";
  const mirrorAway = mirrorShot && !input.scene && !!cards.composition?.place && !/home|apartment|entrance|bedroom/i.test(cards.composition.place);
  const atHome = homeNow && !mirrorAway;
  const occasion = occasionOf({ atHome, mode: t.situation.mode, scene: input.scene, activityEn: t.situation.activityEn, activityKey: t.situation.activityKey });
  const makeup = faceShown ? decideMakeup({ look: t.look, gender: t.subject.gender, occasion, affinity: input.affinity, slot: t.situation.slot, seed }) : null;
  let exposure = decideExposure({ look: t.look, gender: t.subject.gender, purpose: input.purpose, occasion, indoor: t.situation.indoor, scene: input.scene, affinity: input.affinity, faceShown, seed });

  const idRefs = await identityRefs(t, selfieCard ? "selfie" : kind, opts);
  const refs: { role: "identity" | "outfit"; label: string; url: string; bytes: Buffer }[] = [...idRefs];
  // 오늘 같은 옷을 찍은 사진이 있으면 옷 참고 이미지로 (요청당 이미지 최대 3장). 옷차림을 바꾸는 사진(과감한 옷)에는 넣지 않는다
  const clothesVisible = !["daily", "profile"].includes(shot);
  if (clothesVisible && exposure.used !== "revealing" && t.situation.outfitKey && refs.length < 3) {
    // 기준 이미지를 다시 만들었으면 그 전 사진(예전 머리)은 옷 참고로 쓰지 않는다
    const row = await findOutfitRef(t.subject.id, t.situation.outfitKey, t.look.identity.generatedAt);
    const bytes = row ? await loadImage(row.url) : null;
    if (row && bytes) refs.push({ role: "outfit", label: "earlier photo of today's same outfit", url: row.url, bytes });
  }
  // 스타일 레퍼런스(패션·헤어·구도, 얼굴은 흐림): 캐릭터 마스터 다음에 넣는다. Nano Banana 3세대는 여러 장을 잘 다루고, 2.5는 3장 이하가 좋다
  const tier = input.purpose === "profile" ? "master" : input.purpose === "story" ? "bulk" : "photo";
  const cap = /gemini-3/.test(getImageModel(tier)) ? 6 : 3;
  const styles = await pickStyleRefs({ look: t.look, kind: shot, scene: input.scene, revealing: exposure.used === "revealing", seed, max: Math.min(3, cap - refs.length) });
  const allRefs: { role: PromptRef["role"]; label: string; bytes: Buffer }[] = [...refs, ...styles.map((x) => ({ role: "style" as const, label: `${x.role}: ${x.label}`, bytes: x.bytes }))];
  const promptRefs: PromptRef[] = allRefs.map((r) => ({ role: r.role, label: r.label }));
  const parts = allRefs.map((r) => inlineWebp(r.bytes));

  const attempts: PhotoMeta["attempts"] = [];
  // raw: 이미지 모델이 돌려준 원래 크기 그림 (잘라 낼 때 해상도를 잃지 않게), bytes: 사진 크기로 맞춘 것 (품질 검사·저장)
  type Shot = { bytes: Buffer; raw: Buffer; size: [number, number]; qa: QaResult | null; prompt: string; model: string; ms: number };
  // 생성한 뒤 잘라 내는 구도: 원본은 얼굴이 다 나온 근접 셀카로, 모델이 받는 가장 큰 해상도로 만든다
  const postCrop = cards.composition?.postCrop;
  const cardText = cards.composition ? (cards.composition.sourceText ?? cards.composition.text) : "";
  const started = Date.now();
  const build = (fix: string) =>
    buildPhotoPrompt({ kind, base, subject: t.subject, look: t.look, situation: t.situation, scene: input.scene, cards, refs: promptRefs, fix: fix || undefined, variant, profileType: opts.profileType, wear, withFriend, makeup, exposure });
  // 이미지 모델이 옷차림 때문에 거절하면 한 번만 얌전한 옷차림으로 바꿔 다시 찍는다 (사진 자체는 실패시키지 않는다)
  const generate = async (fix: string) => {
    let prompt = build(fix);
    try {
      return { prompt, res: await generateImage([...parts, { text: prompt.text }], prompt.aspect, { hiRes: !!postCrop, priority: priorityOf(input.purpose), tier: input.purpose === "profile" ? "master" : input.purpose === "story" ? "bulk" : "photo" }) };
    } catch (err) {
      if (!isSafetyRefusal(err) || exposure.refusedFrom || (exposure.used !== "fitted" && exposure.used !== "revealing")) throw err;
      console.warn("이미지 모델 거절 → 얌전한 옷차림으로 다시", t.subject.id, exposure.used, err.reason);
      exposure = tamerExposure(exposure);
      prompt = build(fix);
      return { prompt, res: await generateImage([...parts, { text: prompt.text }], prompt.aspect, { hiRes: !!postCrop, priority: priorityOf(input.purpose), tier: input.purpose === "profile" ? "master" : input.purpose === "story" ? "bulk" : "photo" }) };
    }
  };
  const attempt = async (n: number, fix: string): Promise<Shot> => {
    const { prompt, res } = await generate(fix);
    const bytes = await sharp(res.bytes).resize(prompt.size[0], prompt.size[1], { fit: "cover" }).webp({ quality: 82 }).toBuffer();
    const qa = qaOn()
      ? await checkPhoto(
          bytes,
          idRefs.map((r) => r.bytes),
          {
            kind: selfieCard ? "selfie" : (base ?? kind),
            request: `${kind}${base ? ` (${base})` : ""}${variant ? ` [${variant === "mirror" ? "self-taken mirror" : "taken by the friend she is with"}]` : ""}${shot === "daily" && !selfieCard ? " (first-person POV: the character holds the phone and is not visible, except maybe a hand or sleeve)" : ""} — ${input.scene ?? t.situation.activityEn}; ${cardText}`.slice(0, 700),
            age: t.subject.age,
            renderStyle: t.look.renderStyle,
            artStyle: t.look.artStyle,
            face: t.look.face.description,
            body: t.look.body.description,
            hair: hairCheckText(t.look, t.situation.mode),
            outfit: t.situation.items.length
              ? `${worn.map((i) => i.name).join(", ")}${off.length ? `. NOT worn in this photo (must be absent): ${off.map((i) => i.name).join(", ")}` : ""}. ${[!wear.hat && "No hat/cap", !wear.mask && "no face mask", !wear.sunglasses && "no sunglasses"].filter(Boolean).join(", ")}.`
              : undefined,
            context: `${input.scene ?? t.situation.activityEn}; ${t.situation.weatherEn}; ${t.situation.timeEn}`,
            handRule,
            cameraHolder,
            appeal: faceShown ? appealText(t.look.face.appeal ?? DEFAULT_LOOKS, t.subject) : undefined,
            makeup: makeup ? `${makeup.level} — ${makeup.text}` : undefined,
            styling: exposure.used !== "everyday" ? exposure.text : undefined,
          },
        )
      : null;
    attempts.push({ n, overall: qa?.overall ?? 0, pass: qa?.pass ?? true, fix: fix || undefined, issues: qa?.issues });
    return { bytes, raw: res.bytes, size: prompt.size, qa, prompt: prompt.text, model: res.model, ms: res.ms };
  };

  let best: Shot | null = null;
  let fix = "";
  for (let n = 0; n <= maxRetries(); n++) {
    const cur = await attempt(n, fix);
    if (!best || qaRank(cur.qa) > qaRank(best.qa)) best = cur;
    if (!cur.qa || cur.qa.pass) break;
    fix = cur.qa.fix || cur.qa.issues.join("; ");
  }
  // 노출 문제로 걸린 사진은 절대 내보내지 않는다: 얌전한 옷차림으로 한 번 더, 그래도 걸리면 실패
  if (best!.qa?.flags?.includes("explicit")) {
    if (!exposure.refusedFrom && (exposure.used === "fitted" || exposure.used === "revealing")) {
      exposure = tamerExposure(exposure);
      const cur = await attempt(attempts.length, "Dress her in everyday, fully covered clothes; nothing revealing.");
      if (qaRank(cur.qa) > qaRank(best!.qa)) best = cur;
    }
    if (best!.qa?.flags?.includes("explicit")) throw new Error("UNSAFE_IMAGE");
  }
  if (!best) throw new Error("NO_IMAGE");
  // 품질 검사는 원본(얼굴 전체)으로 끝났으니, 이제 얼굴 위치를 찾아 기울이고 잘라 낸다 (못 찾으면 정해 둔 비율로)
  const cropped = postCrop ? await applyPostCrop(postCrop, best.raw, best.size, seed) : null;
  return {
    bytes: cropped?.bytes ?? best.bytes,
    ...(cropped ? { source: await sharp(best.raw).webp({ quality: 90 }).toBuffer() } : {}),
    meta: {
      characterId: t.subject.id,
      characterName: t.subject.name,
      kind,
      purpose: input.purpose,
      scene: input.scene,
      prompt: best.prompt,
      refs: refs.map((r) => ({ role: r.role, label: r.label, url: r.url })),
      cards: { composition: cards.composition?.id, style: cards.style?.id },
      wear,
      makeup: makeup?.level,
      exposure: { level: exposure.level, used: exposure.used, ...(exposure.refusedFrom ? { refusedFrom: exposure.refusedFrom } : {}) },
      ...(makeup?.level === "bare" ? { captionHint: "쌩얼 주의" } : {}),
      ...(cropped ? { postCrop: cropped.info } : {}),
      model: best.model,
      ms: Date.now() - started,
      attempts,
      qa: best.qa,
      outfitKey: t.situation.outfitKey,
      date: t.situation.date,
      slot: t.situation.slot,
      activity: t.situation.activityKey,
    },
  };
}

async function targetFor(c: Character, input: Pick<TakePhotoInput, "date" | "slot" | "mode">): Promise<Target> {
  const look = await getLook(c);
  const s = await situationAt(c, { date: input.date, slot: input.slot, mode: input.mode, look });
  return {
    subject: subjectOf(c),
    look,
    fallbackImage: c.imageUrl,
    situation: {
      activityEn: s.activity.en,
      activityKo: s.activity.ko,
      indoor: s.activity.indoor,
      mode: s.outfit.mode,
      weatherEn: s.weather.en,
      timeEn: s.timeEn,
      items: s.items,
      outfitKey: s.outfit.key,
      date: s.date,
      slot: s.slot,
      activityKey: s.activity.key,
    },
  };
}

/** 캐릭터 사진 한 장 (DM·피드·스토리·미리보기) */
/** 장면이 일정과 다른 곳이면 (일정은 집인데 장면은 바 등) 옷·머리를 장면에 맞는 모드로 */
function modeForScene(scene: string, scheduled: Mode): Mode | undefined {
  const home = sceneTags(scene).includes("home");
  if (home && scheduled !== "home") return "home";
  if (!home && scheduled === "home") return /\b(gym|workout|running|training)\b/i.test(scene) ? "workout" : "out";
  return undefined;
}

/** 잘라 낸 사진이면 원본도 저장하고 메타데이터에 원본 주소를 넣는다 */
async function withSource(r: Rendered): Promise<Rendered["meta"]> {
  if (!r.source || !r.meta.postCrop) return r.meta;
  const sourceUrl = await saveAvatar(r.source);
  return { ...r.meta, postCrop: { ...r.meta.postCrop, sourceUrl } };
}

export async function takePhoto(c: Character, req: TakePhotoInput): Promise<TakePhotoResult> {
  let t = await targetFor(c, req);
  const sceneMode = req.scene && !req.mode ? modeForScene(req.scene, t.situation.mode) : undefined;
  if (sceneMode) t = await targetFor(c, { ...req, mode: sceneMode });
  // '친구가 찍어 준 사진'은 지금 친구와 같이 있을 때만. 아니면 스스로 찍은 셀카로
  const input: TakePhotoInput = req.kind === "friend" && !isWithFriend(req.scene, t.situation) ? { ...req, kind: "selfie" } : req;
  // 기준 이미지가 없으면 백그라운드로 만들기 시작한다 (이번 사진은 예전 프로필로 대신)
  // (기본 캐릭터는 public/에 써야 하므로 개발자 마이그레이션 때만 만든다)
  if (!t.look.identity.front && c.creatorId !== "system" && input.purpose !== "test") startIdentityJob(c);
  if (input.allowReuse && t.situation.outfitKey && input.kind !== "story") {
    const maxAge = input.kind === "selfie" || input.kind === "night" ? 30 * 60_000 : 2 * 3600_000;
    const row = await findReusable(c.id, input.kind, t.situation.outfitKey, maxAge);
    if (row) {
      const meta = await readMeta(row.id);
      // 쌩얼·과감한 옷 사진은 호감도 60 이상인 상대에게만 다시 보낸다
      const intimate = meta?.makeup === "bare" || meta?.exposure?.used === "revealing";
      if (meta && (!intimate || (input.affinity ?? 0) >= 60)) return { url: row.url, meta, reused: true };
    }
  }
  const r = await render(t, input);
  const url = await (input.save ?? saveAvatar)(r.bytes);
  return { url, meta: await saveMeta({ ...(await withSource(r)), url }), reused: false };
}

/* ───────── 프로필 사진 ───────── */

/** 캐릭터의 프로필 사진을 새 파이프라인으로 다시 만든다 (기본 캐릭터는 public/characters/<id>.webp) */
export async function regenerateProfile(c: Character): Promise<TakePhotoResult> {
  const save = c.creatorId === "system" ? (b: Buffer) => savePublicImage(`characters/${c.id}.webp`, b) : saveAvatar;
  return takePhoto(c, { kind: "profile", purpose: "profile", save, slot: "afternoon" });
}

/* ───────── 만들기 화면: 저장 전 초안으로 프로필 만들기 ───────── */

const PROFILE_ACTIVITY: Partial<Record<ProfilePicType, { en: string; ko: string; indoor: boolean; key: string }>> = {
  cafe: { en: "at a cafe window seat with a drink", ko: "카페", indoor: true, key: "cafeSolo" },
  mirror_partial: { en: "at home in front of the entrance mirror before going out", ko: "집 현관 거울 앞", indoor: true, key: "home" },
  night_flash: { en: "on a street at night after meeting friends", ko: "밤거리", indoor: false, key: "nightWalk" },
  travel: { en: "on a short winter trip by the sea", ko: "겨울 여행", indoor: false, key: "walkOut" },
  mood_no_face: { en: "by a window at home in soft light", ko: "집 창가", indoor: true, key: "home" },
};

/**
 * 캐릭터를 저장하기 전, 외형 초안으로 기준 정면 이미지와 프로필 사진을 만든다.
 * 돌려준 look에는 기준 정면 이미지 URL이 들어 있다.
 */
export async function generateDraftProfile(basics: LookBasics, draft?: Look | null, seed?: string): Promise<{ url: string; look: Look; qa: QaResult | null; meta: PhotoMeta }> {
  let look = draft ?? generateLook(basics, { seed: seed ?? crypto.randomUUID() }).look;
  const subject: IdentitySubject = { id: "draft", creatorId: "draft", name: basics.name || "이름 없음", age: basics.age, gender: basics.gender, job: basics.job, hobbies: basics.hobbies, description: basics.description, personality: basics.personality };
  // 1) 기준 정면 이미지 (초안에 이미 있으면 그대로)
  if (!look.identity.front || !(await loadImage(look.identity.front))) {
    // 사용자가 화면에서 기다리는 그림이라 백그라운드 사진(피드·스토리·기준 이미지)보다 먼저 그린다
    const front = await generateIdentityShot("front", subject, look, {}, { urgent: true });
    const url = await saveAvatar(front.bytes);
    look = { ...look, identity: { front: url, generatedAt: new Date().toISOString(), model: front.model } };
    await saveMeta({ url, characterId: "draft", characterName: subject.name, kind: "identity:front", purpose: "identity", prompt: front.prompt, refs: [], cards: {}, model: front.model, ms: front.ms, attempts: [{ n: 0, overall: front.qa?.overall ?? 0, pass: front.qa?.pass ?? true }], qa: front.qa }).catch(() => {});
  }
  // 2) 프로필 사진 (평소 촬영 성향의 프로필 유형으로)
  const date = todayKST();
  const pt = look.photography.profilePic;
  const act = PROFILE_ACTIVITY[pt] ?? { en: "an ordinary everyday place in Seoul", ko: "동네", indoor: pt !== "friend_taken", key: "walkOut" };
  const itemIds = chooseOutfit(look, basics, date, "out", weatherFor(date), 0);
  const items = itemIds.map((id) => look.wardrobe.find((i) => i.id === id)).filter((i): i is NonNullable<typeof i> => Boolean(i));
  const w = weatherFor(date);
  const t: Target = {
    subject,
    look,
    situation: { activityEn: act.en, activityKo: act.ko, indoor: act.indoor, mode: "out", weatherEn: w.en, timeEn: pt === "night_flash" ? "night" : "afternoon", items, date, slot: pt === "night_flash" ? "night" : "afternoon", activityKey: act.key },
  };
  const r = await render(t, { kind: "profile", purpose: "profile", profileType: pt });
  const url = await saveAvatar(r.bytes);
  const saved = await saveMeta({ ...(await withSource(r)), url });
  return { url, look, qa: saved.qa, meta: saved };
}

/** 기준 이미지 한 장만 (사용자가 외형을 고친 뒤 다시 만들 때) */
export async function regenerateIdentityShot(c: Character, shot: IdentityShot) {
  const look = await getLook(c);
  const front = shot === "front" ? null : await loadImage(look.identity.front);
  const upper = shot === "full" ? await loadImage(look.identity.upper) : null;
  const r = await generateIdentityShot(shot, subjectOf(c), look, { front, upper });
  const url = c.creatorId === "system" ? await savePublicImage(`characters/${c.id}/identity/${shot}.webp`, r.bytes) : await saveAvatar(r.bytes);
  await updateLook(c, (l) => ({ ...l, identity: { ...l.identity, [shot]: url } }));
  return { url, qa: r.qa };
}

