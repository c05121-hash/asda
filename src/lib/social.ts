import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { Type } from "@google/genai";
import { generatePhoto, saveAvatar, type PhotoKind } from "./avatar";
import { builtinCharacters, type Character } from "./characters";
import { getGemini, getModel } from "./gemini";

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

export type Post = { id: string; image: string; caption: string; kind: PhotoKind; date: string };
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

const feedPlanSchema = {
  type: Type.OBJECT,
  properties: {
    posts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          caption: { type: Type.STRING, description: "인스타 감성 한국어 캡션 1~2문장 (해시태그 0~2개)" },
          kind: { type: Type.STRING, enum: ["selfie", "ootd_top", "ootd_full", "daily"] },
          scene: { type: Type.STRING, description: "English photo scene: outfit, place, time, pose" },
          daysAgo: { type: Type.INTEGER },
        },
        required: ["caption", "kind", "scene", "daysAgo"],
      },
    },
    highlights: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: "하이라이트 이름 (6자 이내)" },
          caption: { type: Type.STRING },
          kind: { type: Type.STRING, enum: ["selfie", "ootd_top", "ootd_full", "daily"] },
          scene: { type: Type.STRING },
        },
        required: ["title", "caption", "kind", "scene"],
      },
    },
  },
  required: ["posts", "highlights"],
};

/** 캐릭터의 취미·직업에 맞는 피드 게시물과 하이라이트를 만든다 (이미지 생성 포함) */
export async function generateFeed(c: Character, opts = { posts: 4, highlights: 2 }): Promise<Feed> {
  const res = await getGemini().models.generateContent({
    model: getModel(),
    contents: `SNS 계정을 가진 인물의 피드를 만드세요. 게시물 ${opts.posts}개, 스토리 하이라이트 ${opts.highlights}개.
인물: ${c.name} (${c.age ?? ""}세, ${c.job ?? ""})
소개: ${c.description}
성격: ${c.personality}
취미: ${c.hobbies?.join(", ") ?? ""}
게시물은 셀카, 항공샷 OOTD, 전신 OOTD, 일상 사진을 고루 섞고, 직업과 취미가 드러나게. 하이라이트는 여행, 취미, 일상처럼 주제별로.
모두 옷을 입은 일상 사진. 등장인물은 성인.`,
    config: { responseMimeType: "application/json", responseSchema: feedPlanSchema, temperature: 1 },
  });
  const plan = JSON.parse(res.text ?? "{}");
  const today = Date.now();
  // 기본 캐릭터 이미지는 레포에 넣을 수 있게 public/에 저장
  const save =
    c.creatorId === "system"
      ? async (buf: Buffer) => {
          const name = `${randomUUID().slice(0, 8)}.webp`;
          const dir = path.join(process.cwd(), "public", "characters", c.id);
          await mkdir(dir, { recursive: true });
          await writeFile(path.join(dir, name), buf);
          return `/characters/${c.id}/${name}`;
        }
      : saveAvatar;
  const posts: Post[] = [];
  // 이미지 하나가 실패해도 나머지는 살린다
  const tryPhoto = async (kind: PhotoKind, scene: string) => {
    try {
      return await save(await generatePhoto(c, kind, scene));
    } catch (err) {
      console.error("피드 이미지 실패", c.id, err instanceof Error ? err.message : err);
      return null;
    }
  };
  for (const p of (plan.posts ?? []).slice(0, opts.posts)) {
    const url = await tryPhoto(p.kind, p.scene);
    if (!url) continue;
    posts.push({
      id: randomUUID().slice(0, 8),
      image: url,
      caption: p.caption,
      kind: p.kind,
      date: new Date(today - Math.max(1, p.daysAgo) * 86_400_000).toISOString().slice(0, 10),
    });
  }
  const highlights: Highlight[] = [];
  for (const h of (plan.highlights ?? []).slice(0, opts.highlights)) {
    const url = await tryPhoto(h.kind, h.scene);
    if (!url) continue;
    highlights.push({ id: randomUUID().slice(0, 8), title: h.title, image: url, caption: h.caption });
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
    kind: { type: Type.STRING, enum: ["selfie", "ootd_top", "ootd_full", "daily"] },
    scene: { type: Type.STRING, description: "English photo scene" },
  },
  required: ["situation", "caption", "kind", "scene"],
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
        const res = await getGemini().models.generateContent({
          model: getModel(),
          contents: `${c.name}(${c.age ?? ""}세, ${c.job ?? ""}, 취미: ${c.hobbies?.join(", ") ?? ""})의 오늘 SNS 스토리를 만드세요.
오늘 일어난 일의 종류: ${CONDITION_LABEL[cond]} (${cond}). 성격: ${c.personality}
"incident"라면 소소하지만 신경 쓰이는 일(감기, 넘어짐, 일이 꼬임, 좋은 소식 등)로. 현실적인 한국 일상. 옷을 입은 일상 사진.`,
          config: { responseMimeType: "application/json", responseSchema: storyPlanSchema, temperature: 1 },
        });
        const plan = JSON.parse(res.text ?? "{}");
        const image = await saveAvatar(await generatePhoto(c, plan.kind, plan.scene));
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
