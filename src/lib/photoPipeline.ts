import "server-only";
import sharp from "sharp";
import { loadImage, saveAvatar, savePublicImage } from "./avatar";
import type { Character } from "./characters";
import { todayKST } from "./events";
import { generateIdentityShot, startIdentityJob, subjectOf, type IdentitySubject } from "./identity";
import { generateImage, inlineWebp } from "./imageQueue";
import { generateLook } from "./lookGen";
import { getLook, updateLook } from "./lookStore";
import { IDENTITY_SHOTS, type IdentityShot, type Look, type LookBasics, type ProfilePicType, type QaResult, type ShotKind } from "./lookTypes";
import { chooseOutfit, situationAt, weatherFor, type Mode, type Slot } from "./outfit";
import { findOutfitRef, findReusable, readMeta, saveMeta, type PhotoMeta, type PhotoPurpose } from "./photoMeta";
import { buildPhotoPrompt, identityShotsFor, type PromptRef, type PromptSituation } from "./photoPrompt";
import { checkPhoto, qaRank } from "./photoQA";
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

function tagsFor(t: Target, kind: ShotKind): RefTag[] {
  const s = t.situation;
  const tags: RefTag[] = [s.indoor ? "indoor" : "outdoor", /night|evening|after midnight/.test(s.timeEn) ? "night" : "day", "winter"];
  const k = s.activityKey;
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
  if (t.situation.items.some((i) => i.category === "hat" && /cap/.test(i.name))) tags.push("cap");
  const p = t.look.photography;
  tags.push(p.faceExposure === "full" ? "faceVisible" : "faceHidden");
  if (kind === "night") tags.push("night");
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

/* ───────── 핵심 ───────── */

async function render(target: Target, input: TakePhotoInput): Promise<{ bytes: Buffer; meta: Omit<PhotoMeta, "id" | "createdAt" | "url"> }> {
  let t = target;
  const kind = input.kind;
  const base = kind === "story" ? (input.base ?? storyBase(t)) : undefined;
  const shot = base ?? kind;
  const p = t.look.photography;
  // 전신 OOTD는 거울/친구 중 하나로 정하고, 구도 카드도 거기에 맞춘다
  const variant = shot === "ootd_full" ? (input.variant ?? (p.mirrorSelfie >= p.fullBody && t.situation.indoor ? "mirror" : "friend")) : input.variant;
  const opts = { base, profileType: input.profileType ?? (kind === "profile" ? p.profilePic : undefined), variant };
  // 항공샷·친구가 찍는 전신은 보통 가게·건물 바로 밖 길에서 찍는다 (밖이니 아우터를 입는다)
  if ((shot === "ootd_top" || shot === "friend" || (shot === "ootd_full" && variant === "friend")) && t.situation.indoor && t.situation.mode === "out" && !input.scene) {
    t = { ...t, situation: { ...t.situation, indoor: false, activityEn: `on the sidewalk right outside, on the way (${t.situation.activityEn})` } };
  }
  const idRefs = await identityRefs(t, kind, opts);
  const refs: { role: "identity" | "outfit"; label: string; url: string; bytes: Buffer }[] = [...idRefs];
  // 오늘 같은 옷을 찍은 사진이 있으면 옷 참고 이미지로 (요청당 이미지 최대 3장)
  const clothesVisible = !["daily", "profile"].includes(shot);
  if (clothesVisible && t.situation.outfitKey && refs.length < 3) {
    const row = await findOutfitRef(t.subject.id, t.situation.outfitKey);
    const bytes = row ? await loadImage(row.url) : null;
    if (row && bytes) refs.push({ role: "outfit", label: "earlier photo of today's same outfit", url: row.url, bytes });
  }
  const seed = `${t.subject.id}:${kind}:${t.situation.date}:${t.situation.slot}:${Date.now()}`;
  const allow = shot === "profile" ? CARD_ALLOW[opts.profileType ?? ""] : shot === "ootd_full" ? CARD_ALLOW[`ootd_full:${variant}`] : undefined;
  const cards = chooseCards({ kind: shot, tags: tagsFor(t, shot), look: t.look, seed, allow });
  // 거울 셀카는 구도 카드가 정한 거울 앞에서 찍는다 (도서관 책상 + 엘리베이터 거울이 섞이지 않게)
  const mirrorShot = shot === "mirror" || (shot === "ootd_full" && variant === "mirror");
  if (mirrorShot && cards.composition?.place && !input.scene) {
    t = { ...t, situation: { ...t.situation, indoor: true, activityEn: `${cards.composition.place} — a quick mirror photo on a short break (otherwise: ${t.situation.activityEn}); only this mirror spot is visible` } };
  }
  const promptRefs: PromptRef[] = refs.map((r) => ({ role: r.role, label: r.label }));
  const parts = refs.map((r) => inlineWebp(r.bytes));

  const attempts: PhotoMeta["attempts"] = [];
  let best: { bytes: Buffer; qa: QaResult | null; prompt: string; model: string; ms: number } | null = null;
  let fix = "";
  const started = Date.now();
  for (let n = 0; n <= maxRetries(); n++) {
    const prompt = buildPhotoPrompt({ kind, base, subject: t.subject, look: t.look, situation: t.situation, scene: input.scene, cards, refs: promptRefs, fix: fix || undefined, variant, profileType: opts.profileType });
    const res = await generateImage([...parts, { text: prompt.text }], prompt.aspect);
    const bytes = await sharp(res.bytes).resize(prompt.size[0], prompt.size[1], { fit: "cover" }).webp({ quality: 82 }).toBuffer();
    const qa = qaOn()
      ? await checkPhoto(
          bytes,
          idRefs.map((r) => r.bytes),
          {
            kind: base ?? kind,
            request: `${kind}${base ? ` (${base})` : ""}${shot === "daily" ? " (first-person POV: the character holds the phone and is not visible, except maybe a hand or sleeve)" : ""} — ${input.scene ?? t.situation.activityEn}; ${cards.composition?.text ?? ""}`.slice(0, 700),
            age: t.subject.age,
            renderStyle: t.look.renderStyle,
            artStyle: t.look.artStyle,
            face: t.look.face.description,
            body: t.look.body.description,
            hair: t.look.hair.description,
            outfit: t.situation.items.map((i) => i.name).join(", ") || undefined,
            context: `${t.situation.activityEn}; ${t.situation.weatherEn}; ${t.situation.timeEn}`,
          },
        )
      : null;
    attempts.push({ n, overall: qa?.overall ?? 0, pass: qa?.pass ?? true, fix: fix || undefined, issues: qa?.issues });
    if (!best || qaRank(qa) > qaRank(best.qa)) best = { bytes, qa, prompt: prompt.text, model: res.model, ms: res.ms };
    if (!qa || qa.pass) break;
    fix = qa.fix || qa.issues.join("; ");
  }
  return {
    bytes: best!.bytes,
    meta: {
      characterId: t.subject.id,
      characterName: t.subject.name,
      kind,
      purpose: input.purpose,
      scene: input.scene,
      prompt: best!.prompt,
      refs: refs.map((r) => ({ role: r.role, label: r.label, url: r.url })),
      cards: { composition: cards.composition?.id, style: cards.style?.id },
      model: best!.model,
      ms: Date.now() - started,
      attempts,
      qa: best!.qa,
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
export async function takePhoto(c: Character, input: TakePhotoInput): Promise<TakePhotoResult> {
  const t = await targetFor(c, input);
  // 기준 이미지가 없으면 백그라운드로 만들기 시작한다 (이번 사진은 예전 프로필로 대신)
  // (기본 캐릭터는 public/에 써야 하므로 개발자 마이그레이션 때만 만든다)
  if (!t.look.identity.front && c.creatorId !== "system" && input.purpose !== "test") startIdentityJob(c);
  if (input.allowReuse && t.situation.outfitKey && input.kind !== "story") {
    const maxAge = input.kind === "selfie" || input.kind === "night" ? 30 * 60_000 : 2 * 3600_000;
    const row = await findReusable(c.id, input.kind, t.situation.outfitKey, maxAge);
    if (row) {
      const meta = await readMeta(row.id);
      if (meta) return { url: row.url, meta, reused: true };
    }
  }
  const { bytes, meta } = await render(t, input);
  const url = await (input.save ?? saveAvatar)(bytes);
  return { url, meta: await saveMeta({ ...meta, url }), reused: false };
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
    const front = await generateIdentityShot("front", subject, look, {});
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
  const { bytes, meta } = await render(t, { kind: "profile", purpose: "profile", profileType: pt });
  const url = await saveAvatar(bytes);
  const saved = await saveMeta({ ...meta, url });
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

