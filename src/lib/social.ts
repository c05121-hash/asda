import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { Type } from "@google/genai";
import { saveAvatar, savePublicImage } from "./avatar";
import { builtinCharacters, type Character } from "./characters";
import { getGemini, getModel } from "./gemini";
import { ensureIdentity } from "./identity";
import { getLook } from "./lookStore";
import { DM_PHOTO_KINDS, SHOT_LABEL, type DmPhotoKind, type Look } from "./lookTypes";
import { SLOTS, situationAt, type Slot } from "./outfit";
import { takePhoto } from "./photoPipeline";

const DATA = process.env.DATA_DIR || path.join(process.cwd(), ".data");

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}
async function writeJson(file: string, data: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, file);
}

/* ───────── 피드 · 스토리 하이라이트 ───────── */

export type Post = { id: string; image: string; caption: string; kind: DmPhotoKind | "story"; date: string };
export type Highlight = { id: string; title: string; image: string; caption: string };
export type Feed = { posts: Post[]; highlights: Highlight[] };

// 기본 캐릭터 피드는 public/characters/<id>/feed.json (레포에 포함), 사용자 캐릭터는 .data/feeds/<id>.json
const feedFile = (c: Character) =>
  c.creatorId === "system"
    ? path.join(process.cwd(), "public", "characters", c.id, "feed.json")
    : path.join(DATA, "feeds", `${c.id}.json`);

export function getFeed(c: Character): Promise<Feed> {
  return readJson(feedFile(c), { posts: [], highlights: [] });
}

const MODES = ["out", "work", "workout", "home"] as const;
const postItem = {
  type: Type.OBJECT,
  properties: {
    caption: { type: Type.STRING, description: "인스타 감성 한국어 캡션 1~2문장 (해시태그 0~2개)" },
    kind: { type: Type.STRING, enum: [...DM_PHOTO_KINDS] },
    scene: { type: Type.STRING, description: "English: place, action, pose only (the outfit is decided by the server)" },
    daysAgo: { type: Type.INTEGER },
    slot: { type: Type.STRING, enum: [...SLOTS] },
    mode: { type: Type.STRING, enum: [...MODES], description: "out=외출복, work=근무복, workout=운동복, home=집옷" },
  },
  required: ["caption", "kind", "scene", "daysAgo", "slot", "mode"],
};
const feedPlanSchema = {
  type: Type.OBJECT,
  properties: {
    posts: { type: Type.ARRAY, items: postItem },
    highlights: {
      type: Type.ARRAY,
      items: { ...postItem, properties: { ...postItem.properties, title: { type: Type.STRING, description: "하이라이트 이름 (6자 이내)" } }, required: [...postItem.required, "title"] },
    },
  },
  required: ["posts", "highlights"],
};

/** 피드 계획에 넣는 촬영 습관 요약 */
function habitsKo(look: Look) {
  const p = look.photography;
  return `거울 셀카 ${p.mirrorSelfie}/100, 항공샷 OOTD ${p.topDown}/100, 전신 ${p.fullBody}/100, 얼굴 노출 ${p.faceExposure}, 자주 찍는 것: ${p.subjects.join(", ") || "일상"}, 패션: ${look.fashion.primary}·${look.fashion.secondary}`;
}

/** 캐릭터의 취미·직업·촬영 습관에 맞는 피드 게시물과 하이라이트를 만든다 (이미지 생성 포함) */
export async function generateFeed(c: Character, opts = { posts: 4, highlights: 2 }): Promise<Feed> {
  // 기준 이미지가 없으면 먼저 만든다 (피드 얼굴이 프로필·DM과 같도록)
  const look = await ensureIdentity(c).catch(() => getLook(c));
  const now = await situationAt(c, { look });
  const res = await getGemini().models.generateContent({
    model: getModel(),
    contents: `SNS 계정을 가진 인물의 피드를 만드세요. 게시물 ${opts.posts}개, 스토리 하이라이트 ${opts.highlights}개.
인물: ${c.name} (${c.age ?? ""}세, ${c.job ?? ""})
소개: ${c.description}
성격: ${c.personality}
취미: ${c.hobbies?.join(", ") ?? ""}
촬영 습관: ${habitsKo(look)}
지금은 ${now.date} (서울, 겨울). 게시물은 최근 1~20일 사이(daysAgo), 하이라이트는 지난 몇 달 사이의 순간.
게시물은 전부 본인이 휴대폰으로 직접 찍은 셀카 구도입니다. 사진 종류(kind)는 selfie·mirror·ootd_top·night(플래시 셀카) 중에서 고르고, 장소와 상황으로 직업과 취미가 드러나게 하세요. 풍경·음식만 있는 사진이나 남이 찍어 준 사진은 쓰지 마세요.
각 사진의 시간대(slot)와 옷 상황(mode)을 장면에 맞게 정하세요 (예: 헬스장 운동 = workout, 집 = home).
scene은 영어로 장소·행동·포즈만. 하이라이트는 여행, 취미, 일상처럼 주제별로.
모두 옷을 입은 평범한 일상 사진. 등장인물은 성인. 광고·화보 같은 장면은 피하세요.`,
    config: { responseMimeType: "application/json", responseSchema: feedPlanSchema, temperature: 1 },
  });
  const plan = JSON.parse(res.text ?? "{}");
  const today = Date.parse(`${now.date}T12:00:00Z`);
  // 기본 캐릭터 이미지는 레포에 넣을 수 있게 public/에 저장
  const save =
    c.creatorId === "system" ? (buf: Buffer) => savePublicImage(`characters/${c.id}/${randomUUID().slice(0, 8)}.webp`, buf) : saveAvatar;
  type Planned = { caption: string; kind: DmPhotoKind; scene: string; daysAgo: number; slot: Slot; mode: (typeof MODES)[number]; title?: string };
  // 이미지 하나가 실패해도 나머지는 살린다
  const tryPhoto = async (p: Planned) => {
    try {
      const SELFIE_KINDS = ["selfie", "mirror", "ootd_top", "night"] as const;
      const kind = ((SELFIE_KINDS as readonly string[]).includes(p.kind) ? p.kind : p.kind === "ootd_full" ? "mirror" : "selfie") as DmPhotoKind;
      const date = new Date(today - Math.max(1, Math.round(p.daysAgo || 1)) * 86_400_000).toISOString().slice(0, 10);
      const { url } = await takePhoto(c, { kind, scene: String(p.scene ?? "").slice(0, 400), purpose: "feed", date, slot: SLOTS.includes(p.slot) ? p.slot : "afternoon", mode: MODES.includes(p.mode) ? p.mode : undefined, save });
      return { url, date, kind };
    } catch (err) {
      console.error("피드 이미지 실패", c.id, err instanceof Error ? err.message : err);
      return null;
    }
  };
  const planned = ((plan.posts ?? []) as Planned[]).slice(0, opts.posts);
  const shots = await Promise.all(planned.map((p) => tryPhoto(p)));
  const posts: Post[] = [];
  planned.forEach((p, i) => {
    const r = shots[i];
    if (r) posts.push({ id: randomUUID().slice(0, 8), image: r.url, caption: p.caption, kind: r.kind, date: r.date });
  });
  const highlights: Highlight[] = [];
  for (const h of ((plan.highlights ?? []) as Planned[]).slice(0, opts.highlights)) {
    const r = await tryPhoto({ ...h, daysAgo: Math.max(21, h.daysAgo || 30) });
    if (!r) continue;
    highlights.push({ id: randomUUID().slice(0, 8), title: String(h.title ?? SHOT_LABEL[r.kind]).slice(0, 8), image: r.url, caption: h.caption });
  }
  posts.sort((a, b) => b.date.localeCompare(a.date));
  const feed = { posts, highlights };
  await writeJson(feedFile(c), feed);
  return feed;
}

/* ───────── 스토리 ───────── */

export type StoryCondition = "travel" | "outing" | "friends" | "incident" | "chat";
export type Story = {
  id: string;
  characterId: string;
  date: string;
  condition: StoryCondition;
  /** 무슨 일이 있었는지 (대화 프롬프트용) */
  situation: string;
  caption: string;
  image: string;
  createdAt: number;
};

export const CONDITION_LABEL: Record<StoryCondition, string> = {
  travel: "여행을 갔어요",
  outing: "외출했어요",
  friends: "친구를 만났어요",
  incident: "무슨 일이 생겼어요",
  chat: "DM 중에 올렸어요",
};

const storyFile = (date: string) => path.join(DATA, "stories", `${date}.json`);

export function listStories(date: string): Promise<Story[]> {
  return readJson<Story[]>(storyFile(date), []);
}

let storyLock: Promise<unknown> = Promise.resolve();
export async function addStory(story: Omit<Story, "id" | "createdAt">): Promise<Story> {
  const full: Story = { ...story, id: randomUUID().slice(0, 10), createdAt: Date.now() };
  const job = storyLock.then(async () => {
    const list = await listStories(story.date);
    list.push(full);
    await writeJson(storyFile(story.date), list);
  });
  storyLock = job.catch(() => {});
  await job;
  return full;
}

/**
 * 오늘 캐릭터에게 일어난 일 (날짜와 캐릭터로 정해지는 의사 난수: 모두에게 같은 세계).
 * 약 60% 확률로 여행·외출·친구·사건 중 하나가 일어나고, 그러면 스토리가 올라온다.
 */
export function conditionFor(date: string, characterId: string): StoryCondition | null {
  const h = createHash("sha256").update(`${date}:${characterId}`).digest();
  if (h[0] / 255 > 0.6) return null;
  const all: StoryCondition[] = ["outing", "friends", "outing", "incident", "travel"];
  return all[h[1] % all.length];
}

const storyPlanSchema = {
  type: Type.OBJECT,
  properties: {
    situation: { type: Type.STRING, description: "오늘 있었던 일 한두 문장 (한국어)" },
    caption: { type: Type.STRING, description: "스토리에 붙이는 짧은 글 (한국어, 20자 내외)" },
    scene: { type: Type.STRING, description: "English photo scene: place, action, pose (the outfit is decided by the server)" },
  },
  required: ["situation", "caption", "scene"],
};

const generating = new Set<string>();

/** 오늘 스토리가 아직 없으면 만든다. 오래 걸리므로 기다리지 않고 백그라운드로 돌린다. */
export function ensureDailyStories(date: string, characters: Character[] = builtinCharacters) {
  if (generating.has(date)) return true;
  generating.add(date);
  (async () => {
    try {
      const existing = await listStories(date);
      for (const c of characters) {
        const cond = conditionFor(date, c.id);
        if (!cond || existing.some((s) => s.characterId === c.id && s.condition !== "chat")) continue;
        // 지금 시간대에 실제로 하고 있는 일·오늘 입은 옷과 맞는 스토리
        const now = await situationAt(c, { date });
        const res = await getGemini().models.generateContent({
          model: getModel(),
          contents: `${c.name}(${c.age ?? ""}세, ${c.job ?? ""}, 취미: ${c.hobbies?.join(", ") ?? ""})의 오늘 SNS 스토리를 만드세요.
오늘 일어난 일의 종류: ${CONDITION_LABEL[cond]} (${cond}). 성격: ${c.personality}
지금 하는 일: ${now.activity.ko} (${now.activity.place}). 사진은 지금 이 순간에 맞게.
"incident"라면 소소하지만 신경 쓰이는 일(감기, 넘어짐, 일이 꼬임, 좋은 소식 등)로. 현실적인 한국 일상. 옷을 입은 일상 사진.`,
          config: { responseMimeType: "application/json", responseSchema: storyPlanSchema, temperature: 1 },
        });
        const plan = JSON.parse(res.text ?? "{}");
        const { url: image } = await takePhoto(c, { kind: "story", scene: String(plan.scene ?? "").slice(0, 400), purpose: "story", date });
        await addStory({ characterId: c.id, date, condition: cond, situation: plan.situation, caption: plan.caption, image });
      }
    } catch (err) {
      console.error("스토리 생성 실패", err);
    } finally {
      generating.delete(date);
    }
  })();
  return true;
}

export function isGenerating(date: string) {
  return generating.has(date);
}
