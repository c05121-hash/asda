import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { ThinkingLevel, Type } from "@google/genai";
import sharp from "sharp";
import { loadImage } from "./avatar";
import { builtinCharacters, type Character } from "./characters";
import { getGemini, getModel } from "./gemini";
import type { PostComment } from "./postComments";

// 사진을 보고 다는 댓글.
// - 캐릭터 게시물: 작성자와 맞팔인 다른 캐릭터들(기본 캐릭터끼리는 서로 맞팔인 동네 친구)이 사진과 글에 맞게 댓글을 달고, 작성자가 가끔 답글을 단다.
//   게시물마다 한 번만 만들어 파일에 둔다 (모든 플레이어가 같은 댓글을 본다).
// - 내 게시물: 나와 맞팔인 캐릭터가 사진을 보고 댓글을 단다 (sim.ts의 반응 시뮬레이션에서 부른다).

const DIR = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "post-comments");
const fileOf = (key: string) => path.join(DIR, `${key.replace("/", "__")}.json`);
const h = (s: string) => parseInt(createHash("md5").update(s).digest("hex").slice(0, 8), 16);

const persona = (c: Character) => `${c.name}(${c.age ?? ""}세, ${c.job ?? ""}) — 성격: ${String(c.personality).slice(0, 90)} / 말투: ${String(c.speechStyle).slice(0, 70)}`;

async function imagePart(url: string) {
  const bytes = await loadImage(url);
  if (!bytes) return null;
  const small = await sharp(bytes).resize(768, 768, { fit: "inside" }).jpeg({ quality: 82 }).toBuffer();
  return { inlineData: { mimeType: "image/jpeg", data: small.toString("base64") } };
}

/** 캐릭터 게시물의 댓글 (캐시). 아직 없으면 null */
export async function cachedPostComments(key: string): Promise<PostComment[] | null> {
  try {
    return JSON.parse(await readFile(fileOf(key), "utf8")) as PostComment[];
  } catch {
    return null;
  }
}

const running = new Set<string>();
let active = 0;
const waiting: (() => void)[] = [];
const slot = async () => {
  if (active >= 2) await new Promise<void>((r) => waiting.push(r));
  active++;
};
const release = () => {
  active--;
  waiting.shift()?.();
};

/** 캐릭터 게시물 댓글을 (없으면) 백그라운드로 만든다. 사진을 보고 맞팔 친구들이 댓글, 작성자가 답글 */
export function ensurePostComments(c: Character, post: { id: string; image: string; caption: string }, postAt: number) {
  const key = `${c.id}/${post.id}`;
  if (running.has(key)) return;
  running.add(key);
  (async () => {
    if (await cachedPostComments(key)) return;
    await slot();
    try {
      // 작성자와 맞팔인 친구들: 기본 캐릭터끼리는 서로 맞팔 (작성자 제외). 인기 많은 기본 캐릭터 게시물엔 더 많이
      const friends = builtinCharacters.filter((x) => x.id !== c.id).sort((a, b) => h(`${key}:${a.id}`) - h(`${key}:${b.id}`));
      const n = c.creatorId === "system" ? 2 + (h(key) % 3) : h(key) % 3;
      const who = friends.slice(0, n);
      if (!who.length) {
        await save(key, []);
        return;
      }
      const img = await imagePart(post.image);
      if (!img) return;
      const res = await getGemini().models.generateContent({
        model: getModel(),
        contents: [
          {
            role: "user",
            parts: [
              img,
              {
                text: `인스타그램 게시물 사진이다. 올린 사람: ${persona(c)}. 글: "${post.caption}"
아래 사람들은 올린 사람과 서로 맞팔인 친구들이다. 각자 이 사진을 실제로 보고, 사진에 보이는 것(장소·옷·음식·분위기·표정 등)이나 글에 맞는 댓글을 자기 말투로 한 줄씩 단다. 사진에 없는 걸 지어내지 말 것.
친구들:
${who.map((x, i) => `${i + 1}. ${persona(x)}`).join("\n")}
올린 사람은 그중 일부 댓글에 자기 말투로 짧게 답글을 단다 (필요 없으면 null). 해시태그 없이. 실제 20대 인스타 댓글처럼: 짧게(보통 3~20자), 줄임말·ㅋㅋ·ㅠ 자연스럽게, 느낌표·칭찬 문장 나열 금지, '~네요! ~예요!' 같은 AI·상담원 말투 금지, 이모지는 많아야 하나. 예: \"헐 여기 어디야\" / \"ㅋㅋㅋ폼 미쳤다\" / \"색감 뭐야\" / \"나도 데려가\"`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              comments: {
                type: Type.ARRAY,
                items: { type: Type.OBJECT, properties: { n: { type: Type.INTEGER }, text: { type: Type.STRING }, reply: { type: Type.STRING, nullable: true } }, required: ["n", "text"] },
              },
            },
            required: ["comments"],
          },
          temperature: 0.9,
          abortSignal: AbortSignal.timeout(60_000),
        },
      });
      const d = JSON.parse(res.text ?? "{}") as { comments?: { n: number; text: string; reply?: string | null }[] };
      const out: PostComment[] = [];
      (d.comments ?? []).forEach((x, i) => {
        const friend = who[(Number(x.n) || i + 1) - 1];
        if (!friend || !x.text?.trim()) return;
        const at = postAt + (10 + (h(`${key}:${i}:t`) % 240)) * 60_000 * (i + 1);
        out.push({ id: `g${h(`${key}:${i}`).toString(36)}`, by: friend.id, text: x.text.trim().slice(0, 150), at });
        if (x.reply?.trim()) out.push({ id: `gr${h(`${key}:${i}`).toString(36)}`, by: c.id, text: x.reply.trim().slice(0, 150), at: at + (5 + (h(`${key}:${i}:r`) % 180)) * 60_000 });
      });
      await save(key, out);
      console.log(`[댓글] ${key}: 사진을 보고 ${out.length}개`);
    } catch (err) {
      console.error("[댓글] 만들기 실패", key, err instanceof Error ? err.message : err);
    } finally {
      release();
    }
  })().finally(() => running.delete(key));
}

async function save(key: string, list: PostComment[]) {
  await mkdir(DIR, { recursive: true });
  const f = fileOf(key);
  const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(list));
  await rename(tmp, f);
}

/** 내 게시물에 맞팔인 캐릭터가 사진을 보고 다는 댓글 한 줄 */
export async function commentOnMyPost(c: Character, imageUrl: string, caption: string, nickname: string): Promise<string | null> {
  try {
    const img = await imagePart(imageUrl);
    if (!img) return null;
    const res = await getGemini().models.generateContent({
      model: getModel(),
      contents: [
        {
          role: "user",
          parts: [
            img,
            {
              text: `너는 ${persona(c)}. 서로 맞팔인 ${nickname}이(가) 방금 인스타에 이 사진을 올렸다${caption ? ` (글: "${caption}")` : ""}. 사진을 실제로 보고, 보이는 것(장소·옷·음식·분위기·표정 등)에 맞는 댓글을 네 말투로 한 줄 써. 사진에 없는 건 지어내지 마. 해시태그 없이, 댓글 내용만. 실제 20대 인스타 댓글처럼: 짧게(보통 3~20자), 줄임말·ㅋㅋ·ㅠ 자연스럽게, 느낌표·칭찬 문장 나열 금지, '~네요! ~예요!' 같은 AI·상담원 말투 금지, 이모지는 많아야 하나. 예: \"헐 여기 어디야\" / \"ㅋㅋㅋ폼 미쳤다\" / \"색감 뭐야\" / \"나도 데려가\"`,
            },
          ],
        },
      ],
      config: { temperature: 0.9, maxOutputTokens: 1024, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }, abortSignal: AbortSignal.timeout(45_000) },
    });
    const t = res.text?.trim().replace(/^["“]|["”]$/g, "");
    return t ? t.slice(0, 150) : null;
  } catch (err) {
    console.error("[댓글] 내 게시물 댓글 실패", c.id, err instanceof Error ? err.message : err);
    return null;
  }
}
