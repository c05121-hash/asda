import "server-only";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { builtinCharacters, type Character, type CharacterInput } from "./characters";
import { randomIdeal, statsNear, type Stats } from "./compat";
import { deriveSpeechProfile } from "./speechProfile";

// 로그인·Supabase를 붙이기 전까지 쓰는 임시 저장소: 서버의 JSON 파일 하나.
// 이 함수들의 모양을 유지한 채 다음 단계에서 Supabase로 바꾼다.
// 주의: Vercel 같은 서버리스 환경에서는 파일이 유지되지 않는다.
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), ".data");
const FILE = path.join(DATA_DIR, "characters.json");

const BACKUP = `${FILE}.bak`;

async function readUserCharacters(): Promise<Character[]> {
  // 파일이 정말 없을 때만 빈 목록. 있는데 못 읽으면 다시 읽고, 끝내 안 되면 백업에서 복구, 그것도 안 되면 오류
  // (빈 목록을 돌려주면 다음 저장 때 모든 캐릭터가 지워진다)
  for (let i = 0; ; i++) {
    try {
      const list = JSON.parse(await readFile(FILE, "utf8"));
      if (!Array.isArray(list)) throw new SyntaxError("캐릭터 목록이 배열이 아니에요");
      return list as Character[];
    } catch (err) {
      const missing = (err as NodeJS.ErrnoException).code === "ENOENT";
      if (missing && i >= 2) return [];
      if (i >= 5) {
        // 손상된 파일: 그대로 두고(따로 복사) 마지막 정상 백업을 쓴다
        try {
          const list = JSON.parse(await readFile(BACKUP, "utf8")) as Character[];
          await copyFile(FILE, `${FILE}.corrupt-${Date.now()}`).catch(() => {});
          console.error("[store] characters.json이 손상돼 백업에서 복구했어요", err);
          await writeFile(FILE, JSON.stringify(list, null, 2));
          return list;
        } catch {
          throw new Error("캐릭터 목록 파일을 읽지 못했어요.");
        }
      }
      await new Promise((r) => setTimeout(r, 100 * (i + 1)));
    }
  }
}

async function writeUserCharacters(list: Character[]) {
  await mkdir(DATA_DIR, { recursive: true });
  // 지금 파일이 정상이면 백업으로 남겨 둔다 (원자적 교체 전에)
  try {
    JSON.parse(await readFile(FILE, "utf8"));
    await copyFile(FILE, BACKUP);
  } catch {}
  const tmp = `${FILE}.${process.pid}.${randomUUID().slice(0, 6)}.tmp`;
  await writeFile(tmp, JSON.stringify(list, null, 2));
  await rename(tmp, FILE);
}

// 읽기 → 고치기 → 저장 전체를 하나의 잠금으로 묶는다 (동시에 두 요청이 고치면 한쪽이 지워지던 문제)
const lock = globalThis as unknown as { __darakCharLock?: Promise<unknown> };
async function mutateCharacters<T>(fn: (list: Character[]) => T | Promise<T>, save: (out: T) => boolean = () => true): Promise<T> {
  const run = (lock.__darakCharLock ?? Promise.resolve()).then(async () => {
    const list = await readUserCharacters();
    const out = await fn(list);
    if (save(out)) await writeUserCharacters(list);
    return out;
  });
  lock.__darakCharLock = run.catch(() => {});
  return run;
}

export async function listPublicCharacters(): Promise<Character[]> {
  const mine = (await readUserCharacters())
    .filter((c) => c.visibility === "public")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return [...mine, ...builtinCharacters];
}

/** 개발자 마이그레이션용: 모든 캐릭터 (기본 + 사용자, 비공개 포함) */
export async function listAllCharacters(): Promise<Character[]> {
  return [...builtinCharacters, ...(await readUserCharacters())];
}

export async function listCharactersBy(creatorId: string): Promise<Character[]> {
  return (await readUserCharacters())
    .filter((c) => c.creatorId === creatorId && c.origin !== "crowd")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** 공개 캐릭터, 또는 본인이 만든 비공개 캐릭터만 돌려준다 */
export async function findCharacter(id: string, viewerId?: string | null): Promise<Character | null> {
  const c = builtinCharacters.find((b) => b.id === id) ?? (await readUserCharacters()).find((u) => u.id === id);
  if (!c) return null;
  if (c.visibility === "private" && c.creatorId !== viewerId) return null;
  return c;
}

/** 만들 때마다 이상형 표와 수준을 랜덤으로 붙인다 */
export async function createCharacter(
  input: CharacterInput,
  creatorId: string,
  extra: { stats?: Stats; origin?: "crowd" } = {},
): Promise<Character> {
  const id = randomUUID().slice(0, 12);
  const gender = input.gender ?? "여성";
  const c: Character = {
    ...input,
    gender,
    id,
    creatorId,
    createdAt: new Date().toISOString(),
    ideal: randomIdeal(`${id}:${Math.random()}`, gender),
    // 직접 만든 캐릭터는 외모를 예쁜 쪽으로 시작한다 (플레이어 수준에 맞출 때는 extra.stats로 넘어온다)
    stats: extra.stats ?? statsNear({ looks: 82, wealth: 55, education: 58, career: 55 }, id, 12),
    ...(extra.origin ? { origin: extra.origin } : {}),
  };
  // 이 사람의 타이핑 습관을 만들 때 정해서 저장한다 (늘 같은 사람처럼)
  c.speechProfile = deriveSpeechProfile(c);
  await mutateCharacters((list) => {
    list.unshift(c);
  });
  return c;
}

export async function updateCharacter(id: string, input: CharacterInput, creatorId: string): Promise<Character | null> {
  return mutateCharacters(
    (list) => {
      const i = list.findIndex((c) => c.id === id && c.creatorId === creatorId);
      if (i < 0) return null;
      list[i] = { ...list[i], ...input, gender: input.gender ?? list[i].gender };
      return list[i];
    },
    (out) => out !== null,
  );
}

export async function deleteCharacter(id: string, creatorId: string): Promise<boolean> {
  return mutateCharacters(
    (list) => {
      const i = list.findIndex((c) => c.id === id && c.creatorId === creatorId);
      if (i < 0) return false;
      list.splice(i, 1);
      return true;
    },
    (ok) => ok,
  );
}

/** 게임 로직이 붙이는 값(수준 등)을 고친다 */
export async function patchCharacter(id: string, patch: Partial<Character>): Promise<void> {
  await mutateCharacters(
    (list) => {
      const i = list.findIndex((c) => c.id === id);
      if (i < 0) return false;
      list[i] = { ...list[i], ...patch };
      return true;
    },
    (ok) => ok,
  );
}
