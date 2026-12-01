import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Type } from "@google/genai";
import sharp, { type OverlayOptions } from "sharp";
import { getGemini, getModel } from "./gemini";
import type { Look } from "./lookTypes";

// 사용자가 준 스타일 레퍼런스(패션·체형·헤어·촬영 구도)를 실제 이미지로 모델에 넣는다.
// - 사용권은 사용자가 확인했다. 그래도 사진 속 실존 인물의 얼굴은 흐리게 지운 뒤 넣는다 (캐릭터가 그 사람을 닮지 않게).
// - 얼굴(FACE)·메이크업(MAKEUP) 레퍼런스는 이미지로 넣지 않는다: 얼굴 자체가 내용이라 흐리면 쓸모가 없고, 그대로 넣으면 실존 인물을 닮는다.
// - 교복·학교 배경 사진(PHOTO-007)은 쓰지 않는다.
// - 레퍼런스 팩은 .data/reference-pack (git에 올리지 않음). 없으면 아무것도 넣지 않고 텍스트만으로 찍는다.

const PACK = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "reference-pack");
const BLURRED = path.join(PACK, "blurred");
const EXCLUDED = new Set(["PHOTO-007"]);

export type StyleRole = "fashion" | "body" | "hair" | "composition";
export type StyleRef = { id: string; role: StyleRole; label: string; bytes: Buffer };

type Entry = { id: string; category: string; subtype: string; description: string; file: string };

let index: Promise<Entry[]> | null = null;
function loadIndex(): Promise<Entry[]> {
  index ??= (async () => {
    try {
      const manifest = JSON.parse(await readFile(path.join(PACK, "reference_manifest.json"), "utf8")) as { items: { id: string; category: string; subtype?: string; description?: string }[] };
      const report = JSON.parse(await readFile(path.join(PACK, "images", "download_report.json"), "utf8")) as { id: string; status: string; file?: string }[];
      const files = new Map(report.filter((r) => r.status === "downloaded" && r.file).map((r) => [r.id, r.file!]));
      return manifest.items
        .filter((m) => files.has(m.id) && !EXCLUDED.has(m.id) && ["FASHION", "BODY", "HAIR", "PHOTO"].includes(m.category))
        .map((m) => ({ id: m.id, category: m.category, subtype: m.subtype ?? "", description: m.description ?? "", file: path.join(PACK, files.get(m.id)!) }));
    } catch {
      console.warn("[스타일 레퍼런스] 레퍼런스 팩이 없어 텍스트만으로 생성합니다.");
      return [];
    }
  })();
  return index;
}

/** 사진 속 얼굴을 찾아 흐리게 지운 사본 (캐시). 얼굴을 못 찾으면 null: 안전하게 쓰지 않는다 */
async function blurredCopy(e: Entry): Promise<Buffer | null> {
  const out = path.join(BLURRED, `${e.id}.webp`);
  try {
    return await readFile(out);
  } catch {}
  try {
    const src = await readFile(e.file);
    const img = sharp(src).rotate();
    const { width = 0, height = 0 } = await img.metadata();
    if (!width || !height) return null;
    const small = await sharp(src).rotate().resize(768, 768, { fit: "inside" }).jpeg({ quality: 85 }).toBuffer();
    const res = await getGemini().models.generateContent({
      model: getModel(),
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: "image/jpeg", data: small.toString("base64") } },
            { text: "Return the bounding box of EVERY human face in this image (including faces in mirrors and small background faces) as [ymin, xmin, ymax, xmax] normalized to 0-1000. Include the whole head area from hairline to chin. If there are no faces, return an empty list." },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: { type: Type.OBJECT, properties: { faces: { type: Type.ARRAY, items: { type: Type.ARRAY, items: { type: Type.NUMBER } } } }, required: ["faces"] },
        temperature: 0,
        abortSignal: AbortSignal.timeout(45_000),
      },
    });
    const faces = (JSON.parse(res.text ?? "{}").faces ?? []) as number[][];
    const base = await sharp(src).rotate().resize(1024, 1024, { fit: "inside" }).toBuffer();
    const { width: W = 0, height: H = 0 } = await sharp(base).metadata();
    const overlays: OverlayOptions[] = [];
    for (const f of faces) {
      if (!Array.isArray(f) || f.length !== 4) continue;
      const [y0, x0, y1, x1] = f.map((v) => Math.max(0, Math.min(1000, Number(v))));
      // 머리 전체가 가려지게 넉넉히 넓힌다
      const padX = (x1 - x0) * 0.3;
      const padY = (y1 - y0) * 0.3;
      const left = Math.max(0, Math.floor(((x0 - padX) / 1000) * W));
      const top = Math.max(0, Math.floor(((y0 - padY) / 1000) * H));
      const w = Math.min(W - left, Math.ceil(((x1 - x0 + 2 * padX) / 1000) * W));
      const h = Math.min(H - top, Math.ceil(((y1 - y0 + 2 * padY) / 1000) * H));
      if (w < 4 || h < 4) continue;
      // 강한 모자이크: 아주 작게 줄였다가 키운 뒤 흐린다 (얼굴을 알아볼 수 없게)
      const patch = await sharp(base).extract({ left, top, width: w, height: h }).resize(6, 6, { fit: "fill" }).resize(w, h, { fit: "fill", kernel: "nearest" }).blur(12).toBuffer();
      overlays.push({ input: patch, left, top });
    }
    // 얼굴 영역을 받지 못한 사진은 쓰지 않는다 (구도 레퍼런스는 얼굴이 꼭 있어야 하는 셀카라 0개면 실패로 본다)
    if (!overlays.length && (e.category === "PHOTO" || e.category === "HAIR")) {
      console.warn(`[스타일 레퍼런스] ${e.id}: 얼굴 위치를 못 찾아 쓰지 않습니다.`);
      return null;
    }
    const outBytes = await sharp(base).composite(overlays).webp({ quality: 82 }).toBuffer();
    await mkdir(BLURRED, { recursive: true });
    await writeFile(out, outBytes);
    console.log(`[스타일 레퍼런스] ${e.id}: 얼굴 ${overlays.length}개 흐림 처리 → 캐시 (${createHash("sha256").update(outBytes).digest("hex").slice(0, 12)})`);
    return outBytes;
  } catch (err) {
    console.warn(`[스타일 레퍼런스] ${e.id} 준비 실패:`, err instanceof Error ? err.message : err);
    return null;
  }
}

/* ───────── 고르기 ───────── */

// 패션 스타일 → 어울리는 레퍼런스 (manifest의 분류를 사람이 읽고 정한 대응표)
const FASHION_BY_STYLE: Record<string, string[]> = {
  스트릿: ["FASHION-003", "FASHION-009", "FASHION-001"],
  캐주얼: ["FASHION-010", "FASHION-008", "FASHION-002"],
  미니멀: ["FASHION-005", "FASHION-002"],
  빈티지: ["FASHION-003", "FASHION-008"],
  Y2K: ["FASHION-004", "FASHION-009"],
  캠퍼스룩: ["FASHION-010", "FASHION-002"],
  고프코어: ["FASHION-009", "FASHION-003"],
  시티보이: ["FASHION-001", "FASHION-009"],
  걸리시: ["FASHION-007", "FASHION-010"],
  페미닌: ["FASHION-007", "FASHION-002"],
  모던: ["FASHION-005", "FASHION-001"],
  스포티: ["FASHION-009", "FASHION-004"],
  클래식: ["FASHION-008", "FASHION-006"],
  아메카지: ["FASHION-008", "FASHION-003"],
  오피스룩: ["FASHION-006", "FASHION-002"],
  복합: ["FASHION-001", "FASHION-008", "FASHION-007"],
};
const HAIR_BY_SHAPE = (h: Look["hair"]): string | null =>
  ["chin", "ear"].includes(h.length) ? "HAIR-002" : ["shoulder", "collarbone"].includes(h.length) ? "HAIR-005" : h.texture.includes("wav") || h.texture.includes("perm") ? "HAIR-004" : ["chest", "waist"].includes(h.length) && h.bangs !== "none" ? "HAIR-001" : null;
const BODY_BY_TYPE = (b: Look["body"]): string => (b.heightCm < 158 ? "BODY-004" : b.bodyType === "볼륨감" || b.bodyType === "통통" ? "BODY-003" : ["운동형", "탄탄", "근육질"].includes(b.bodyType) ? "BODY-001" : "BODY-002");

const pickOne = (ids: string[], seed: string) => ids[parseInt(createHash("md5").update(seed).digest("hex").slice(0, 6), 16) % ids.length];

/**
 * 이번 사진에 넣을 스타일 레퍼런스 (최대 max장). 정체성은 항상 캐릭터 마스터가 정하고, 이 레퍼런스들은 역할만 빌린다.
 * kind: 사진 종류, scene: 장면 설명, revealing: 과감한 옷차림을 입는 사진인지
 */
export async function pickStyleRefs(o: { look: Look; kind: string; scene?: string; revealing?: boolean; identityShot?: "upper" | "full"; seed: string; max: number }): Promise<StyleRef[]> {
  if (o.max <= 0) return [];
  const idx = await loadIndex();
  if (!idx.length) return [];
  const byId = new Map(idx.map((e) => [e.id, e]));
  const want: { id: string; role: StyleRole; label: string }[] = [];
  const clothes = o.identityShot ? false : !["daily", "profile"].includes(o.kind);
  if (o.identityShot) {
    want.push({ id: BODY_BY_TYPE(o.look.body), role: "body", label: "body silhouette and natural full-body standing pose reference (face blurred)" });
  }
  if (clothes) {
    const pool = o.revealing ? ["FASHION-011"] : (FASHION_BY_STYLE[o.look.fashion.primary] ?? FASHION_BY_STYLE.복합);
    want.push({ id: pickOne(pool, `${o.seed}:fashion`), role: "fashion", label: o.revealing ? "adult going-out neckline styling reference (face blurred)" : "fashion styling reference for her taste (face blurred)" });
  }
  if (/차 안|차에서|운전|car\b|in the car/i.test(o.scene ?? "")) want.push({ id: pickOne(["PHOTO-001", "PHOTO-003"], `${o.seed}:car`), role: "composition", label: "in-car selfie composition reference (face blurred)" });
  else if (o.kind === "mirror") want.push({ id: "PHOTO-004", role: "composition", label: "mirror-selfie composition reference (face blurred)" });
  const hair = HAIR_BY_SHAPE(o.look.hair);
  if (hair && !o.identityShot) want.push({ id: hair, role: "hair", label: "haircut and hair texture reference (face blurred)" });

  const out: StyleRef[] = [];
  for (const w of want) {
    if (out.length >= o.max) break;
    const e = byId.get(w.id);
    if (!e) {
      console.warn(`[스타일 레퍼런스] ${w.id}: 파일이 없어 건너뜁니다.`);
      continue;
    }
    const bytes = await blurredCopy(e);
    if (bytes) out.push({ id: w.id, role: w.role, label: w.label, bytes });
  }
  return out;
}
