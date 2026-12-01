import "server-only";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { QaResult, ShotKind } from "./lookTypes";
import type { PostCropInfo } from "./postCrop";

// 생성한 사진마다 메타데이터(프롬프트, 참고 이미지, 모델, 시간, 품질 검사)를 남긴다.
// .data/photo-meta/<id>.json + 목록 index.jsonl. 개발자 패널과 재사용(같은 옷·같은 종류) 판단에 쓴다.

const DIR = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "photo-meta");
const INDEX = path.join(DIR, "index.jsonl");

export type PhotoPurpose = "dm" | "feed" | "story" | "profile" | "preview" | "identity" | "test";

export type PhotoMeta = {
  id: string;
  url: string;
  characterId: string;
  characterName: string;
  kind: ShotKind | `identity:${string}`;
  purpose: PhotoPurpose;
  scene?: string;
  prompt: string;
  /** 요청에 첨부한 이미지 (참고 사진은 글 카드만 쓰므로 여기엔 캐릭터 자신의 이미지뿐) */
  refs: { role: "identity" | "outfit"; label: string; url: string }[];
  cards: { composition?: string; style?: string };
  /** 이번 사진에서 쓴 모자·마스크·선글라스 */
  wear?: { hat: boolean; mask: boolean; sunglasses: boolean };
  /** 이번 사진의 화장 (bare = 쌩얼: 집 + 호감도 60 이상일 때만) */
  makeup?: "full" | "light" | "minimal" | "bare" | "groomed";
  /** 노출 성향과 이번에 쓴 옷차림. refusedFrom이 있으면 이미지 모델이 거절해 얌전하게 다시 찍은 것 */
  exposure?: { level: "modest" | "normal" | "bold"; used: "covered" | "everyday" | "fitted" | "revealing"; refusedFrom?: string };
  /** DM 말풍선에 붙이면 좋은 말 (예: 쌩얼 주의) */
  captionHint?: string;
  /**
   * 생성한 뒤에 기울이고 잘라 낸 사진 (예: 눈 클로즈업). url은 자른 사진, sourceUrl은 품질 검사를 한 원본.
   * qa·attempts는 원본 기준이다
   */
  postCrop?: PostCropInfo & { sourceUrl?: string };
  model: string;
  createdAt: string;
  ms: number;
  attempts: { n: number; overall: number; pass: boolean; fix?: string; issues?: string[] }[];
  qa: QaResult | null;
  outfitKey?: string;
  date?: string;
  slot?: string;
  activity?: string;
};

export type PhotoIndexRow = Pick<PhotoMeta, "id" | "url" | "characterId" | "kind" | "purpose" | "createdAt" | "outfitKey"> & { overall: number | null; pass: boolean | null };

export async function saveMeta(meta: Omit<PhotoMeta, "id" | "createdAt"> & { id?: string; createdAt?: string }): Promise<PhotoMeta> {
  const full: PhotoMeta = { ...meta, id: meta.id ?? randomUUID(), createdAt: meta.createdAt ?? new Date().toISOString() };
  await mkdir(DIR, { recursive: true });
  await writeFile(path.join(DIR, `${full.id}.json`), JSON.stringify(full, null, 2));
  const row: PhotoIndexRow = {
    id: full.id,
    url: full.url,
    characterId: full.characterId,
    kind: full.kind,
    purpose: full.purpose,
    createdAt: full.createdAt,
    outfitKey: full.outfitKey,
    overall: full.qa?.overall ?? null,
    pass: full.qa ? full.qa.pass : null,
  };
  await appendFile(INDEX, JSON.stringify(row) + "\n");
  return full;
}

export async function readIndex(): Promise<PhotoIndexRow[]> {
  try {
    return (await readFile(INDEX, "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        try {
          return JSON.parse(l) as PhotoIndexRow;
        } catch {
          return null;
        }
      })
      .filter((r): r is PhotoIndexRow => Boolean(r));
  } catch {
    return [];
  }
}

export async function readMeta(id: string): Promise<PhotoMeta | null> {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(DIR, `${id}.json`), "utf8")) as PhotoMeta;
  } catch {
    return null;
  }
}

/** 최근 사진 메타 (새것부터) */
export async function listMeta(opts: { characterId?: string; limit?: number } = {}): Promise<PhotoMeta[]> {
  const rows = (await readIndex()).filter((r) => !opts.characterId || r.characterId === opts.characterId);
  const recent = rows.slice(-(opts.limit ?? 20)).reverse();
  const metas = await Promise.all(recent.map((r) => readMeta(r.id)));
  return metas.filter((m): m is PhotoMeta => Boolean(m));
}

/** 같은 옷·같은 종류로 최근에 찍은 사진 (다시 보내도 자연스러울 때 재사용) */
export async function findReusable(characterId: string, kind: ShotKind, outfitKey: string, maxAgeMs: number): Promise<PhotoIndexRow | null> {
  const now = Date.now();
  const rows = await readIndex();
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (now - Date.parse(r.createdAt) > maxAgeMs) break;
    if (r.characterId === characterId && r.kind === kind && r.outfitKey === outfitKey && r.pass !== false && r.purpose !== "preview") return r;
  }
  return null;
}

/** 오늘 같은 옷이 잘 보이는 사진 (옷 참고 이미지로 쓴다) */
export async function findOutfitRef(characterId: string, outfitKey: string, since?: string): Promise<PhotoIndexRow | null> {
  const rows = await readIndex();
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (since && r.createdAt < since) continue;
    if (r.characterId === characterId && r.outfitKey === outfitKey && ["ootd_full", "mirror", "ootd_top", "friend"].includes(r.kind) && r.pass !== false) return r;
  }
  return null;
}
