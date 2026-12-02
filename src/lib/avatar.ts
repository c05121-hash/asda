import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

// 생성 이미지 파일 저장소.
//   사용자 캐릭터·DM·스토리 이미지: .data/avatars/<uuid>.webp (URL /api/avatars/<uuid>.webp)
//   기본 캐릭터 이미지: public/characters/... (레포에 포함)
// 이미지 생성 자체는 imageQueue.ts(큐·백오프), 프롬프트는 photoPrompt.ts, 전체 흐름은 photoPipeline.ts.

export { getImageModel } from "./imageQueue";

export type ImageStyle = "anime" | "realistic";

// 로그인·Supabase Storage 전까지 서버 폴더에 저장한다 (store.ts와 같은 임시 방식)
const DIR = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "avatars");
export const AVATAR_URL = /^\/api\/avatars\/[a-f0-9-]{36}\.webp$/;
/** public/characters 아래 기본 캐릭터 이미지 */
const PUBLIC_URL = /^\/characters\/[a-z0-9-]+(\/[a-z0-9-]+)?(\/[a-zA-Z0-9-]+)?\.webp$/;

export async function saveAvatar(bytes: Buffer): Promise<string> {
  await mkdir(DIR, { recursive: true });
  const file = `${randomUUID()}.webp`;
  await writeFile(path.join(DIR, file), bytes);
  return `/api/avatars/${file}`;
}

export async function readAvatar(file: string): Promise<Buffer | null> {
  if (!/^[a-f0-9-]{36}\.webp$/.test(file)) return null;
  try {
    return await readFile(path.join(DIR, file));
  } catch {
    return null;
  }
}

/** 기본 캐릭터 이미지를 public/에 쓴다 (예: characters/yoon-sohee/identity/front.webp) */
export async function savePublicImage(rel: string, bytes: Buffer): Promise<string> {
  const url = `/${rel.replace(/^\/+/, "")}`;
  if (!PUBLIC_URL.test(url)) throw new Error("BAD_PUBLIC_PATH");
  const file = path.join(process.cwd(), "public", url);
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, bytes);
  await rename(tmp, file);
  return url;
}

/** 이미지 URL의 바이트 (기본 캐릭터는 public/, 생성 이미지는 .data/) */
export async function loadImage(url: string | null | undefined): Promise<Buffer | null> {
  if (!url) return null;
  const clean = url.split("?")[0];
  if (PUBLIC_URL.test(clean)) {
    try {
      return await readFile(path.join(process.cwd(), "public", clean));
    } catch {
      return null;
    }
  }
  if (AVATAR_URL.test(clean)) return readAvatar(clean.split("/").pop()!);
  return null;
}

/** 예전 이름 (캐릭터 프로필 이미지 바이트) */
export const loadProfileImage = loadImage;
