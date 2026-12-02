import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Type } from "@google/genai";
import sharp from "sharp";
import type { FaceType } from "./compat";
import { getGemini, getModel } from "./gemini";

// 얼굴 레퍼런스 → 새 얼굴 설계.
// 얼굴 레퍼런스는 실존 인물(아이돌·배우) 사진이라, 이미지 모델에 그대로 넣으면 그 사람을 닮은 얼굴이 나온다.
// 그래서 분석 모델이 각 사진에서 특징만 글로 뽑고(이름·신원 없이), 같은 얼굴상의 레퍼런스 2~3장에서
// 눈·코·입·얼굴형·비율을 섞어 '새 얼굴 설계'를 만든다. 이미지 모델은 이 설계(글)만 받는다.

const PACK = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "reference-pack");
const CACHE = path.join(PACK, "face-analysis");

type FaceStudy = {
  faceShape: string;
  proportions: string;
  eyes: string;
  brows: string;
  nose: string;
  lips: string;
  jawChin: string;
  cheeks: string;
  skin: string;
  makeup: string;
  vibe: string;
};

const FIELDS: (keyof FaceStudy)[] = ["faceShape", "proportions", "eyes", "brows", "nose", "lips", "jawChin", "cheeks", "skin", "makeup", "vibe"];

type Entry = { id: string; type: string; file: string };
let index: Promise<Entry[]> | null = null;
function loadIndex(): Promise<Entry[]> {
  index ??= (async () => {
    try {
      const manifest = JSON.parse(await readFile(path.join(PACK, "reference_manifest.json"), "utf8")) as { items: { id: string; category: string; subtype?: string }[] };
      const report = JSON.parse(await readFile(path.join(PACK, "images", "download_report.json"), "utf8")) as { id: string; status: string; file?: string }[];
      const files = new Map(report.filter((r) => r.status === "downloaded" && r.file).map((r) => [r.id, r.file!]));
      return manifest.items
        .filter((m) => m.category === "FACE" && files.has(m.id))
        .map((m) => ({ id: m.id, type: (m.subtype ?? "").split("·")[0].trim(), file: path.join(PACK, files.get(m.id)!) }));
    } catch {
      return [];
    }
  })();
  return index;
}

/** 얼굴 레퍼런스 한 장의 특징 (캐시). 이름·신원은 묻지도 적지도 않는다 */
async function study(e: Entry): Promise<FaceStudy | null> {
  const out = path.join(CACHE, `${e.id}.json`);
  try {
    return JSON.parse(await readFile(out, "utf8")) as FaceStudy;
  } catch {}
  try {
    const small = await sharp(await readFile(e.file)).rotate().resize(768, 768, { fit: "inside" }).jpeg({ quality: 85 }).toBuffer();
    const res = await getGemini().models.generateContent({
      model: getModel(),
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: "image/jpeg", data: small.toString("base64") } },
            {
              text: `You are a character face designer. Describe ONLY the visual design features of the face in this photo, in precise short English phrases a portrait artist could use, so the features can be recombined into a NEW fictional face. Do not identify, name or guess who the person is, and do not mention any person, group or brand. Be concrete (shapes, angles, relative sizes, proportions such as forehead/midface/lower-face thirds and eye spacing), not vague praise.`,
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: { type: Type.OBJECT, properties: Object.fromEntries(FIELDS.map((f) => [f, { type: Type.STRING }])), required: FIELDS },
        temperature: 0.2,
        abortSignal: AbortSignal.timeout(60_000),
      },
    });
    const d = JSON.parse(res.text ?? "{}") as FaceStudy;
    if (!d.eyes) return null;
    await mkdir(CACHE, { recursive: true });
    await writeFile(out, JSON.stringify(d, null, 2));
    console.log(`[얼굴 레퍼런스] ${e.id} 분석 → 캐시`);
    return d;
  } catch (err) {
    console.warn(`[얼굴 레퍼런스] ${e.id} 분석 실패:`, err instanceof Error ? err.message : err);
    return null;
  }
}

const h = (s: string) => parseInt(createHash("md5").update(s).digest("hex").slice(0, 8), 16);

/**
 * 이 얼굴상 레퍼런스 3장에서 부위별로 다른 사람의 특징을 골라 섞은 '새 얼굴 설계' (시드가 같으면 같은 설계).
 * 레퍼런스 팩이 없거나 그 얼굴상 레퍼런스가 없으면 null.
 */
export async function designFace(faceType: FaceType, seed: string): Promise<string | null> {
  const all = (await loadIndex()).filter((e) => e.type === faceType);
  if (all.length < 2) return null;
  // 시드로 3장을 고른다 (캐릭터마다 다른 조합)
  const picked = [...all].sort((a, b) => h(`${seed}:${a.id}`) - h(`${seed}:${b.id}`)).slice(0, 3);
  const studies = (await Promise.all(picked.map(study))).filter((x): x is FaceStudy => !!x);
  if (studies.length < 2) return null;
  const from = (i: number) => studies[i % studies.length];
  // 부위마다 다른 레퍼런스에서: 한 사람의 얼굴이 통째로 옮겨지지 않게
  const a = from(0), b = from(1), c = from(2);
  return [
    `FACE DESIGN — an ORIGINAL face synthesized from several separate ${faceType} face studies; it must not resemble any single source or any real person:`,
    `face shape ${c.faceShape}; proportions ${c.proportions};`,
    `eyes ${a.eyes}; brows ${b.brows};`,
    `nose ${b.nose}; lips ${a.lips};`,
    `jaw and chin ${c.jawChin}; cheeks ${b.cheeks};`,
    `skin ${a.skin}; mood ${[a.vibe, c.vibe].join(" / ")}.`,
  ].join(" ");
}
