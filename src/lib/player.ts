import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { headers } from "next/headers";

// 로그인 전 임시 신원: 접속 IP를 해시한 값. (같은 와이파이를 쓰는 사람은 같은 플레이어로 묶이고,
// 모바일 데이터처럼 IP가 바뀌면 다른 플레이어가 된다.) 로그인이 붙으면 Supabase 사용자 ID로 바꾼다.
export async function getPlayerId(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  const salt = process.env.PLAYER_ID_SALT || "darak-dev";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 20);
}

export type PlayerProfile = {
  nickname: string;
  age: number;
  gender: "남성" | "여성" | "기타" | "밝히지 않음";
  job: string;
  hobbies: string;
  personality: string;
  appearance: string;
  intro: string;
};

export type FollowStatus = "met" | "requested" | "mutual";

export type Encounter = {
  activity: string;
  title: string;
  scene: string;
  choices: { text: string; fit: "good" | "neutral" | "bad" }[];
  outcomes: { good: string; neutral: string; bad: string };
  /** 기존 히로인이 등장하면 그 ID, 새 히로인이면 null */
  characterId: string | null;
  /** 새 히로인일 때 어떤 사람인지 한 줄 */
  heroineHint?: string;
};

export type DayRecord = {
  encounter: Encounter;
  chosen?: number;
  result?: "good" | "neutral" | "bad";
  /** 새 히로인 만들기를 마쳤는지 */
  heroineId?: string;
};

export type PlayerState = {
  profile: PlayerProfile | null;
  follows: Record<string, { status: FollowStatus; since: number }>;
  affinity: Record<string, number>;
  /** 캐릭터와 처음 만난 이벤트 요약. 대화 프롬프트에 들어간다 */
  memories: Record<string, string>;
  /** YYYY-MM-DD(한국 시간) → 그날의 이벤트 */
  days: Record<string, DayRecord>;
  /** 좋아요를 누른 스토리 ID */
  likes: string[];
};

const EMPTY: PlayerState = { profile: null, follows: {}, affinity: {}, memories: {}, days: {}, likes: [] };
const DIR = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "players");
const file = (id: string) => path.join(DIR, `${id}.json`);

export async function loadPlayer(id: string): Promise<PlayerState> {
  try {
    return { ...EMPTY, ...JSON.parse(await readFile(file(id), "utf8")) };
  } catch {
    return structuredClone(EMPTY);
  }
}

const locks = new Map<string, Promise<unknown>>();

/** 한 플레이어의 상태를 읽고-고치고-쓰기를 순서대로 처리한다 */
export async function updatePlayer<T>(id: string, fn: (s: PlayerState) => T | Promise<T>): Promise<T> {
  const prev = locks.get(id) ?? Promise.resolve();
  const job = prev.then(async () => {
    const s = await loadPlayer(id);
    const out = await fn(s);
    await mkdir(DIR, { recursive: true });
    const tmp = `${file(id)}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(s));
    await rename(tmp, file(id));
    return out;
  });
  locks.set(id, job.catch(() => {}));
  return job;
}

export function clampAffinity(n: number) {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function describeProfile(p: PlayerProfile | null): string {
  if (!p) return "";
  return [
    `닉네임: ${p.nickname}`,
    `나이: ${p.age}세`,
    `성별: ${p.gender}`,
    p.job && `직업: ${p.job}`,
    p.hobbies && `취미: ${p.hobbies}`,
    p.personality && `성격: ${p.personality}`,
    p.appearance && `외모: ${p.appearance}`,
    p.intro && `자기소개: ${p.intro}`,
  ]
    .filter(Boolean)
    .join("\n");
}
