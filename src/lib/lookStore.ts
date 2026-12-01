import "server-only";
import { access, copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { statsOf, type Character } from "./characters";
import { BUILTIN_ART_STYLE, generateLook, normalizeFace, normalizeLook, upgradeMakeup, BUILTIN_LOOKS_FLOOR } from "./lookGen";
import { lookSchema } from "./lookSchema";
import type { Look, LookBasics } from "./lookTypes";

// 외형 저장소.
//   기본 캐릭터: public/characters/<id>/look.json (레포에 포함), 기준 이미지는 public/characters/<id>/identity/*.webp
//   사용자 캐릭터: .data/looks/<id>.json, 기준 이미지는 .data/avatars/<uuid>.webp
// 외형 파일이 없는 예전 캐릭터는 ID를 시드로 같은 값을 만들어 쓴다 (매번 같은 결과).

const DATA = process.env.DATA_DIR || path.join(process.cwd(), ".data");

/** 외형 생성에 쓰는 캐릭터 기본 정보 */
export function basicsOf(c: Pick<Character, "id" | "name" | "age" | "gender" | "job" | "hobbies" | "description" | "personality" | "imageStyle" | "stats">): LookBasics {
  const st = statsOf(c as Character);
  return {
    name: c.name,
    age: Math.max(19, c.age ?? 24),
    gender: c.gender ?? "여성",
    job: c.job,
    hobbies: c.hobbies,
    description: c.description,
    personality: c.personality,
    imageStyle: "realistic",
    // 기본 캐릭터(히로인)는 확실히 예쁜 쪽에서 시작한다. 플레이어 수준에 맞춘 캐릭터는 스탯 그대로
    looks: (c as Character).creatorId === "system" ? Math.max(st.looks, BUILTIN_LOOKS_FLOOR) : st.looks,
    wealth: st.wealth,
  };
}

export type LookOwner = Pick<Character, "id" | "creatorId">;
const isBuiltin = (c: LookOwner) => c.creatorId === "system";

export function lookFile(c: LookOwner) {
  return isBuiltin(c) ? path.join(process.cwd(), "public", "characters", c.id, "look.json") : path.join(DATA, "looks", `${c.id}.json`);
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

let writing: Promise<unknown> = Promise.resolve();
async function writeJson(file: string, data: unknown) {
  const job = writing.then(async () => {
    await mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2));
    await rename(tmp, file);
  });
  writing = job.catch(() => {});
  return job;
}

/** 저장된 외형만 읽는다 (없으면 null) */
export async function loadLook(c: LookOwner): Promise<Look | null> {
  const raw = await readJson<unknown>(lookFile(c));
  if (!raw) return null;
  const parsed = lookSchema.safeParse(raw);
  if (!parsed.success) {
    console.warn("외형 파일 형식 오류", c.id, parsed.error.issues[0]?.message);
    return null;
  }
  return parsed.data as Look;
}

/** 저장된 외형이 없을 때 쓰는 결정적 외형 (기본 캐릭터는 ID 시드) */
export function defaultLook(c: Character): Look {
  return generateLook(basicsOf(c), { seed: c.id, artStyle: BUILTIN_ART_STYLE[c.id] }).look;
}

/**
 * 캐릭터 외형. 저장본이 없으면 시드로 만들고, 사용자 캐릭터는 그 자리에서 저장한다.
 * (기본 캐릭터는 개발자 마이그레이션 때만 파일로 쓴다)
 */
const exists = (f: string) => access(f).then(() => true, () => false);

export async function getLook(c: Character): Promise<Look> {
  let saved = await loadLook(c);
  // 파일이 있는데 못 읽었으면(다른 쓰기와 겹쳐 잠깐 안 보임 등) 잠시 뒤 다시 읽는다
  for (let i = 0; !saved && i < 5 && (await exists(lookFile(c))); i++) {
    await new Promise((r) => setTimeout(r, 150 * (i + 1)));
    saved = await loadLook(c);
  }
  if (saved) {
    // 실사↔2D는 캐릭터의 imageStyle을 따른다 (자동 변환 없음: 사용자가 바꾼 경우에만 달라진다)
    if (saved.renderStyle !== "realistic") return normalizeLook(saved, basicsOf(c)).look;
    // 얼굴 묘사는 불러올 때마다 다시 만든다 (얼굴 크기·분위기 같은 새 항목이 예전 외형에도 반영되게. 특징 값은 그대로)
    return upgradeMakeup({ ...saved, face: normalizeFace(saved.face, basicsOf(c)) }, basicsOf(c));
  }
  // 파일이 있는데 끝내 못 읽으면 절대 기본 외형으로 덮어쓰지 않는다 (사용자가 만든 외형이 사라진다). 망가진 파일은 따로 남겨 둔다
  if (await exists(lookFile(c))) {
    await copyFile(lookFile(c), `${lookFile(c)}.unreadable-${Date.now()}`).catch(() => {});
    throw new Error(`외형 파일을 읽지 못했어요: ${c.id}`);
  }
  const look = defaultLook(c);
  if (!isBuiltin(c)) await saveLook(c, look);
  return look;
}

export async function saveLook(c: LookOwner, look: Look): Promise<Look> {
  const next = { ...look, updatedAt: new Date().toISOString() };
  await writeJson(lookFile(c), next);
  return next;
}

// 같은 캐릭터의 외형을 동시에 고치지 않도록 캐릭터별로 줄 세운다
const chains = new Map<string, Promise<unknown>>();
export async function updateLook(c: Character, fn: (look: Look) => Look | Promise<Look>): Promise<Look> {
  const prev = chains.get(c.id) ?? Promise.resolve();
  const job = prev.then(async () => saveLook(c, await fn(await getLook(c))));
  chains.set(
    c.id,
    job.catch(() => {}),
  );
  return job;
}

/* ───────── 만들기 화면의 초안 ─────────
   캐릭터를 저장하기 전에 /api/avatars가 기준 얼굴과 프로필 사진을 만든다.
   그때 쓴 외형 초안을 프로필 이미지 파일 이름으로 묶어 두었다가, 캐릭터를 저장할 때 가져온다. */

const draftFile = (avatarUrl: string) => {
  const m = avatarUrl.match(/^\/api\/avatars\/([a-f0-9-]{36})\.webp$/);
  return m ? path.join(DATA, "look-drafts", `${m[1]}.json`) : null;
};

export async function saveDraftLook(avatarUrl: string, look: Look) {
  const f = draftFile(avatarUrl);
  if (f) await writeJson(f, look);
}

export async function loadDraftLook(avatarUrl: string | null | undefined): Promise<Look | null> {
  const f = avatarUrl ? draftFile(avatarUrl) : null;
  if (!f) return null;
  const raw = await readJson<unknown>(f);
  const parsed = lookSchema.safeParse(raw);
  return parsed.success ? (parsed.data as Look) : null;
}
