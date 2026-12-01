import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { getGemini } from "./gemini";

export type ImageStyle = "anime" | "realistic";

const STYLE_PROMPT: Record<ImageStyle, string> = {
  anime:
    "2D anime-style illustration, clean line art, soft cel shading, expressive eyes, polished character key visual",
  realistic:
    "photorealistic portrait photograph, natural soft light, shallow depth of field, 85mm lens, realistic skin texture",
};

export type AvatarSubject = {
  name: string;
  tagline: string;
  description?: string;
  personality?: string;
  scenario?: string;
};

export function buildAvatarPrompt(s: AvatarSubject, style: ImageStyle): string {
  return [
    "Create one square profile picture (1:1) for a character in a chat app.",
    `Style: ${STYLE_PROMPT[style]}.`,
    "Framing: head and shoulders, subject centered, looking toward the viewer, simple background that hints at the character's setting.",
    "Rules: no text, letters, logos, watermark or frame. Fully clothed and non-sexual, suitable for a public profile picture.",
    "The character is fictional: do not resemble any real person, celebrity, or existing copyrighted character.",
    "If the character is not human (for example an animal), draw it as that creature.",
    "Character details (Korean):",
    `- 이름: ${s.name}`,
    `- 한 줄 소개: ${s.tagline}`,
    s.description ? `- 소개: ${s.description}` : "",
    s.personality ? `- 성격: ${s.personality}` : "",
    s.scenario ? `- 상황: ${s.scenario}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function getImageModel() {
  return process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
}

/** 이미지를 생성해 512px WebP로 줄인 바이트를 돌려준다 */
export async function generateAvatar(s: AvatarSubject, style: ImageStyle): Promise<Buffer> {
  const res = await getGemini().models.generateContent({
    model: getImageModel(),
    contents: buildAvatarPrompt(s, style),
    config: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1" } },
  });
  const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part?.inlineData?.data) throw new Error("NO_IMAGE");
  return sharp(Buffer.from(part.inlineData.data, "base64")).resize(512, 512, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
}

// 로그인·Supabase Storage 전까지 서버 폴더에 저장한다 (store.ts와 같은 임시 방식)
const DIR = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "avatars");
export const AVATAR_URL = /^\/api\/avatars\/[a-f0-9-]{36}\.webp$/;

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
