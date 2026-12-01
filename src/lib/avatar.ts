import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { looksPrompt } from "./compat";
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
  gender?: "남성" | "여성";
  /** 게임 안 외모 수준 0~100. 플레이어 수준에 맞춰 차등 */
  looks?: number;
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
    s.gender ? `- 성별: ${s.gender === "남성" ? "male" : "female"}` : "",
    s.looks != null ? `Appearance level: ${looksPrompt(s.looks)}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function getImageModel() {
  return process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
}

/** 이미지를 생성해 512px WebP로 줄인 바이트를 돌려준다 */
/**
 * 이미지 모델은 가끔 그림 대신 글만 돌려주거나(재시도), 분당 한도에 걸린다(429: 잠시 기다렸다 재시도).
 */
async function imageOnce(contents: Parameters<ReturnType<typeof getGemini>["models"]["generateContent"]>[0]["contents"], aspectRatio: string) {
  let empty = 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await getGemini().models.generateContent({
        model: getImageModel(),
        contents,
        config: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio } },
      });
      const data = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
      if (data) return Buffer.from(data, "base64");
      console.warn("이미지 없음", res.candidates?.[0]?.finishReason);
      if (++empty >= 2) break;
    } catch (err) {
      if ((err as { status?: number }).status !== 429 || attempt === 4) throw err;
      await new Promise((r) => setTimeout(r, 8000 * (attempt + 1)));
    }
  }
  throw new Error("NO_IMAGE");
}

export async function generateAvatar(s: AvatarSubject, style: ImageStyle): Promise<Buffer> {
  const raw = await imageOnce(buildAvatarPrompt(s, style), "1:1");
  return sharp(raw).resize(512, 512, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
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

/** 캐릭터 프로필 이미지 바이트 (기본 캐릭터는 public/, 생성 이미지는 .data/) */
export async function loadProfileImage(url: string | null): Promise<Buffer | null> {
  if (!url) return null;
  if (url.startsWith("/characters/") && /^\/characters\/[a-z0-9-]+\.webp$/.test(url)) {
    try {
      return await readFile(path.join(process.cwd(), "public", url));
    } catch {
      return null;
    }
  }
  if (AVATAR_URL.test(url)) return readAvatar(url.split("/").pop()!);
  return null;
}

export type PhotoKind = "selfie" | "ootd_top" | "ootd_full" | "daily";

// 사진 종류별 구도. 실제 SNS에서 흔한 촬영 방식(거울 셀카, 항공샷, 전신 OOTD)을 글로만 설명한다.
const KIND_PROMPT: Record<PhotoKind, { text: string; aspect: string; size: [number, number] }> = {
  selfie: {
    text: "Phone selfie or mirror selfie posted on social media: face visible, natural casual expression, arm's-length or mirror angle, candid everyday vibe, sometimes the phone partly covers the chin.",
    aspect: "3:4",
    size: [720, 960],
  },
  ootd_top: {
    text: "Top-down 'high-angle' OOTD shot: the phone is held above at arm's length pointing down at their own body, showing the outfit and shoes from above while standing on pavement or a street; face cropped out or only partly visible at the top edge; wide-angle phone lens perspective.",
    aspect: "3:4",
    size: [720, 960],
  },
  ootd_full: {
    text: "Full-body outfit photo, head to toe visible, standing naturally in a clean hallway, street corner or in front of a full-length mirror; fashion lookbook style, vertical framing.",
    aspect: "9:16",
    size: [720, 1280],
  },
  daily: {
    text: "Casual phone photo of what they are seeing or doing right now (food, cafe table, view, place, hobby items); the character may be absent or only their hands visible.",
    aspect: "3:4",
    size: [720, 960],
  },
};

const PHOTO_STYLE: Record<ImageStyle, string> = {
  anime: "Render the whole photo as a 2D anime-style illustration (clean line art, soft cel shading) while keeping the smartphone photo composition.",
  realistic: "Photorealistic smartphone photo, natural lighting, slight phone-camera grain, not studio-like.",
};

/**
 * 캐릭터가 보내거나 올리는 사진. 프로필 이미지를 참고 이미지로 넣어 같은 인물로 그린다.
 * 성인 캐릭터라도 사진은 옷을 입은 일상 사진만 만든다.
 */
export async function generatePhoto(
  c: AvatarSubject & { imageUrl: string | null; imageStyle: ImageStyle },
  kind: PhotoKind,
  scene: string,
): Promise<Buffer> {
  const ref = kind === "daily" ? null : await loadProfileImage(c.imageUrl);
  const k = KIND_PROMPT[kind];
  const prompt = [
    ref
      ? "Using the reference image, create a new photo of the SAME character: keep the same face, hairstyle, age and overall look."
      : `Character: ${c.name}, ${c.tagline}. ${c.description ?? ""}`,
    `Composition: ${k.text}`,
    `Scene: ${scene}.`,
    `Style: ${PHOTO_STYLE[c.imageStyle]}`,
    "Rules: no text, captions, app UI, watermark or phone screen overlay. Fully clothed and non-sexual.",
    "The character is fictional: do not resemble any real person or existing copyrighted character.",
  ].join("\n");
  const parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [{ text: prompt }];
  if (ref) parts.unshift({ inlineData: { mimeType: "image/webp", data: ref.toString("base64") } });

  const raw = await imageOnce([{ role: "user", parts }], k.aspect);
  return sharp(raw).resize(k.size[0], k.size[1], { fit: "cover" }).webp({ quality: 80 }).toBuffer();
}
