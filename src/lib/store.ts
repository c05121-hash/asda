import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { builtinCharacters, type Character, type CharacterInput } from "./characters";

// 로그인·Supabase를 붙이기 전까지 쓰는 임시 저장소: 서버의 JSON 파일 하나.
// 이 함수들의 모양을 유지한 채 다음 단계에서 Supabase로 바꾼다.
// 주의: Vercel 같은 서버리스 환경에서는 파일이 유지되지 않는다.
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), ".data");
const FILE = path.join(DATA_DIR, "characters.json");

async function readUserCharacters(): Promise<Character[]> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as Character[];
  } catch {
    return [];
  }
}

let writing: Promise<unknown> = Promise.resolve();
async function writeUserCharacters(list: Character[]) {
  const job = writing.then(async () => {
    await mkdir(DATA_DIR, { recursive: true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(list, null, 2));
    await rename(tmp, FILE);
  });
  writing = job.catch(() => {});
  return job;
}

export async function listPublicCharacters(): Promise<Character[]> {
  const mine = (await readUserCharacters())
    .filter((c) => c.visibility === "public")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return [...mine, ...builtinCharacters];
}

export async function listCharactersBy(creatorId: string): Promise<Character[]> {
  return (await readUserCharacters())
    .filter((c) => c.creatorId === creatorId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** 공개 캐릭터, 또는 본인이 만든 비공개 캐릭터만 돌려준다 */
export async function findCharacter(id: string, viewerId?: string | null): Promise<Character | null> {
  const c = builtinCharacters.find((b) => b.id === id) ?? (await readUserCharacters()).find((u) => u.id === id);
  if (!c) return null;
  if (c.visibility === "private" && c.creatorId !== viewerId) return null;
  return c;
}

export async function createCharacter(input: CharacterInput, creatorId: string): Promise<Character> {
  const list = await readUserCharacters();
  const c: Character = { ...input, id: randomUUID().slice(0, 12), creatorId, createdAt: new Date().toISOString() };
  await writeUserCharacters([c, ...list]);
  return c;
}

export async function updateCharacter(id: string, input: CharacterInput, creatorId: string): Promise<Character | null> {
  const list = await readUserCharacters();
  const i = list.findIndex((c) => c.id === id && c.creatorId === creatorId);
  if (i < 0) return null;
  list[i] = { ...list[i], ...input };
  await writeUserCharacters(list);
  return list[i];
}

export async function deleteCharacter(id: string, creatorId: string): Promise<boolean> {
  const list = await readUserCharacters();
  const next = list.filter((c) => !(c.id === id && c.creatorId === creatorId));
  if (next.length === list.length) return false;
  await writeUserCharacters(next);
  return true;
}
