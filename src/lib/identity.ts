import "server-only";
import sharp from "sharp";
import { loadImage, saveAvatar, savePublicImage } from "./avatar";
import type { Character } from "./characters";
import { generateImage, inlineWebp } from "./imageQueue";
import { basicsOf, getLook, saveLook, updateLook } from "./lookStore";
import { IDENTITY_SHOTS, type IdentityPack, type IdentityShot, type Look, type QaResult } from "./lookTypes";
import { saveMeta } from "./photoMeta";
import { buildIdentityPrompt, hairCheckText, type PromptSubject } from "./photoPrompt";
import { DEFAULT_LOOKS, appealText } from "./lookGen";
import { checkPhoto, qaRank, rankCandidates } from "./photoQA";
import { designFace } from "./faceRefs";
import { pickStyleRefs } from "./styleRefs";

// 캐릭터 기준 이미지(Identity Pack): 정면 → 45도 → 옆 → 상반신 → 전신.
// 정면을 먼저 만들고, 나머지는 정면 이미지를 실제 입력으로 넣어 같은 사람으로 만든다.
// 이후 모든 프로필·셀카·OOTD·피드·스토리 사진은 이 이미지들을 참고 이미지로 넣는다.

export type IdentitySubject = PromptSubject & { id: string; creatorId: string };

export type ShotResult = { bytes: Buffer; prompt: string; model: string; qa: QaResult | null; ms: number; tries: number };

const maxRetries = () => Math.max(0, Math.min(3, Number(process.env.IMAGE_MAX_RETRIES ?? 1)));
const qaOn = () => process.env.IMAGE_QA !== "off";

/** 기준 이미지 한 장 (품질 검사 후 한 번까지 다시 생성) */
/** 외모 '예쁨' 이상이면 정면 마스터를 몇 장 만들어 가장 나은 것을 고른다 (IMAGE_MASTER_CANDIDATES, 기본 3, 최대 4) */
const masterCandidates = (appeal: number) => Math.max(1, Math.min(4, Number(process.env.IMAGE_MASTER_CANDIDATES) || (appeal >= 88 ? 4 : 3)));
/** 후보 고르기: 외모 수준 점수를 가장 크게 보고, 치명적인 문제(손·해부학·머리 불일치 등)는 크게 깎는다 */
const masterScore = (r: ShotResult) => (r.qa?.scores.appeal ?? 5) * 20 + qaRank(r.qa) - ((r.qa?.scores.hairMatch ?? 10) < 7 ? 30 : 0);

export async function generateIdentityShot(
  shot: IdentityShot,
  s: IdentitySubject,
  look: Look,
  refs: { front?: Buffer | null; upper?: Buffer | null },
  opts: { urgent?: boolean; single?: boolean } = {},
): Promise<ShotResult> {
  const k = shot === "front" && !opts.single && (look.face.appeal ?? DEFAULT_LOOKS) >= 75 ? masterCandidates(look.face.appeal ?? DEFAULT_LOOKS) : 1;
  if (k > 1) {
    const cands = (await Promise.allSettled(Array.from({ length: k }, () => generateIdentityShot(shot, s, look, refs, { ...opts, single: true })))).flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    if (!cands.length) throw new Error("정면 마스터 후보를 하나도 만들지 못했어요.");
    // 치명적인 문제(해부학·손·머리 불일치 등)가 있는 후보는 빼고, 나머지를 나란히 비교해 가장 예쁜 것을 고른다
    const ok = cands.filter((c) => !c.qa || (qaRank(c.qa) >= (c.qa.overall ?? 0) - 1 && (c.qa.scores.hairMatch ?? 10) >= 7));
    const pool = ok.length ? ok : cands;
    const order = await rankCandidates(
      pool.map((c) => c.bytes),
      { face: look.face.description, appeal: appealText(look.face.appeal ?? DEFAULT_LOOKS, s), vibe: look.face.vibe },
    );
    const chosen = order ? pool[order[0]] : pool.sort((a, b) => masterScore(b) - masterScore(a))[0];
    console.log(`[마스터] ${s.name}: 후보 ${cands.length}장 (문제 없는 후보 ${ok.length}장) → ${order ? `비교 순위 ${order.map((i) => i + 1).join(">")}` : "개별 점수"}로 선택`);
    return chosen;
  }
  const front = shot === "front" ? null : (refs.front ?? null);
  const images = [front, shot === "full" ? (refs.upper ?? null) : null].filter((b): b is Buffer => Boolean(b));
  // 정면 마스터(처음 얼굴을 만드는 사진): 같은 얼굴상의 얼굴 레퍼런스 특징을 섞은 새 얼굴 설계를 글로 넣는다
  const faceDesign = shot === "front" && !front && s.gender !== "남성" && (look.face.appeal ?? DEFAULT_LOOKS) >= 75 ? await designFace(look.face.faceType, look.seed) : null;
  const base = buildIdentityPrompt(shot, s, look, Boolean(front), { faceDesign });
  // 상반신·전신 기준: 비슷한 체형의 실사 사진(얼굴 흐림)을 자세·옷 핏 참고로 마지막에 넣는다
  const bodyRef = shot === "full" || shot === "upper" ? (await pickStyleRefs({ look, kind: "identity", identityShot: shot, seed: s.id, max: 1 }))[0] : undefined;
  const bodyNote = bodyRef
    ? "\nSTYLE REFERENCE: the LAST attached image shows an unrelated real person whose face is blurred out on purpose — use it ONLY for a natural standing pose and how clothes fall on a similar build. Never copy that person or draw a blurred face; the face comes from the front image and the body proportions from BODY PROFILE."
    : "";
  let best: ShotResult | null = null;
  let fix = "";
  // 정면은 이후 모든 사진의 머리 기준이라 머리(특히 앞머리)를 더 엄격하게 보고 한 번 더 기회를 준다
  const strictHair = shot === "front";
  const rank = (qa: QaResult | null) => qaRank(qa) - (strictHair && qa && (qa.scores.hairMatch ?? 10) < 8 ? 15 : 0);
  // 마스터 후보는 다시 찍지 않고 한 번씩만 (여러 장 중에서 고르므로)
  const tries = opts.single ? 0 : maxRetries() + (strictHair ? 1 : 0);
  for (let n = 0; n <= tries; n++) {
    const text = fix ? `${base.text}\nCORRECTIONS FROM THE PREVIOUS ATTEMPT (apply these): ${fix}` : base.text;
    const res = await generateImage([...images.map((b) => inlineWebp(b)), ...(bodyRef ? [inlineWebp(bodyRef.bytes)] : []), { text: text + bodyNote }], base.aspect, { priority: opts.urgent || shot === "front" ? 2 : 3, tier: "master" });
    const bytes = await sharp(res.bytes).resize(base.size[0], base.size[1], { fit: "cover" }).webp({ quality: 86 }).toBuffer();
    const qa = qaOn()
      ? await checkPhoto(bytes, front ? [front] : [], {
          kind: "identity",
          request: `flattering identity reference image (${shot}) of the character (no phone, camera or extra hand visible anywhere — a visible phone is a composition failure): simple fitted top, clean wall, soft window light, the character's usual expression; the head must be small relative to the shoulders when the FACE says a small head`,
          age: s.age,
          renderStyle: look.renderStyle,
          artStyle: look.artStyle,
          face: look.face.description,
          body: shot === "full" || shot === "upper" ? look.body.description : undefined,
          hair: hairCheckText(look),
          appeal: appealText(look.face.appeal ?? DEFAULT_LOOKS, s),
        })
      : null;
    const cur: ShotResult = { bytes, prompt: text, model: res.model, qa, ms: res.ms, tries: res.tries };
    if (!best || rank(qa) > rank(best.qa)) best = cur;
    const hairOk = !strictHair || !qa || (qa.scores.hairMatch ?? 10) >= 8;
    if (!qa || (qa.pass && hairOk)) break;
    fix = `${hairOk ? "" : `The hair must match HAIR exactly — ${look.hair.bangs === "none" ? "no bangs at all" : `the ${look.hair.bangs} bangs clearly visible over the forehead`}, same color shade and parting. `}${qa.fix || qa.issues.join("; ")}`;
  }
  return best!;
}

const isBuiltin = (s: { creatorId: string }) => s.creatorId === "system";

async function saveShot(s: IdentitySubject, shot: IdentityShot, bytes: Buffer): Promise<string> {
  return isBuiltin(s) ? savePublicImage(`characters/${s.id}/identity/${shot}.webp`, bytes) : saveAvatar(bytes);
}

/**
 * 기준 이미지 세트를 만든다. 이미 있는 장은 건너뛴다(regenerate면 모두 새로).
 * onShot이 있으면 한 장 끝날 때마다 불러서 중간 결과를 저장할 수 있게 한다.
 */
export async function buildIdentityPack(
  s: IdentitySubject,
  look: Look,
  opts: { regenerate?: boolean; shots?: IdentityShot[]; onShot?: (shot: IdentityShot, url: string) => Promise<void>; onStep?: (shot: IdentityShot) => void } = {},
): Promise<IdentityPack> {
  const pack: IdentityPack = { ...look.identity };
  const wanted = opts.shots ?? [...IDENTITY_SHOTS];
  if (opts.regenerate) for (const s of wanted) delete pack[s];
  let front = pack.front ? await loadImage(pack.front) : null;
  // 정면이 (다시) 만들어지면 나머지도 그 정면에 맞춰 모두 새로 만든다
  const frontChanged = !front;
  if (frontChanged) for (const s of IDENTITY_SHOTS) delete pack[s];
  let upper = pack.upper ? await loadImage(pack.upper) : null;
  let model = pack.model;
  for (const shot of IDENTITY_SHOTS) {
    if (pack[shot]) continue;
    if (!frontChanged && !wanted.includes(shot)) continue;
    if (shot !== "front" && !front) break;
    opts.onStep?.(shot);
    const r = await generateIdentityShot(shot, s, look, { front, upper });
    const url = await saveShot(s, shot, r.bytes);
    pack[shot] = url;
    model = r.model;
    if (shot === "front") front = r.bytes;
    if (shot === "upper") upper = r.bytes;
    await saveMeta({
      url,
      characterId: s.id,
      characterName: s.name,
      kind: `identity:${shot}`,
      purpose: "identity",
      prompt: r.prompt,
      refs: shot === "front" ? [] : [{ role: "identity", label: "front", url: pack.front ?? "" }],
      cards: {},
      model: r.model,
      ms: r.ms,
      attempts: [{ n: 0, overall: r.qa?.overall ?? 0, pass: r.qa?.pass ?? true }],
      qa: r.qa,
    }).catch(() => {});
    await opts.onShot?.(shot, url);
  }
  return { ...pack, generatedAt: new Date().toISOString(), model };
}

/* ───────── 백그라운드 작업 (상태 조회용) ───────── */

export type IdentityJob = {
  state: "running" | "done" | "error";
  step?: IdentityShot;
  done: IdentityShot[];
  startedAt: string;
  finishedAt?: string;
  error?: string;
};

const g = globalThis as unknown as { __darakIdentityJobs?: Map<string, IdentityJob> };
const jobs: Map<string, IdentityJob> = (g.__darakIdentityJobs ??= new Map());

export function identityJob(id: string): IdentityJob | null {
  return jobs.get(id) ?? null;
}

export function subjectOf(c: Character): IdentitySubject {
  const b = basicsOf(c);
  return { id: c.id, creatorId: c.creatorId, name: c.name, age: b.age, gender: b.gender, job: c.job, hobbies: c.hobbies, description: c.description, personality: c.personality };
}

/** 기준 이미지 생성을 백그라운드로 시작한다 (이미 돌고 있으면 그 상태를 돌려준다) */
export function startIdentityJob(c: Character, opts: { regenerate?: boolean; shots?: IdentityShot[]; then?: () => Promise<unknown> } = {}): IdentityJob {
  const cur = jobs.get(c.id);
  if (cur?.state === "running") return cur;
  const job: IdentityJob = { state: "running", done: [], startedAt: new Date().toISOString() };
  jobs.set(c.id, job);
  (async () => {
    try {
      await runIdentity(c, opts, job);
      job.state = "done";
      await opts.then?.();
    } catch (err) {
      console.error("기준 이미지 생성 실패", c.id, err instanceof Error ? err.message : err);
      job.state = "error";
      job.error = "기준 이미지를 만들지 못했어요. 잠시 후 다시 시도해 주세요.";
    } finally {
      job.finishedAt = new Date().toISOString();
      job.step = undefined;
    }
  })();
  return job;
}

/** 기준 이미지를 (없는 것만) 만들고 기다린다. 피드 생성처럼 이미 백그라운드인 곳에서 쓴다 */
export async function ensureIdentity(c: Character): Promise<Look> {
  const look = await getLook(c);
  if (IDENTITY_SHOTS.every((s) => look.identity[s])) return look;
  const running = jobs.get(c.id);
  if (running?.state === "running") {
    while (jobs.get(c.id)?.state === "running") await new Promise((r) => setTimeout(r, 3000));
    return getLook(c);
  }
  const job: IdentityJob = { state: "running", done: [], startedAt: new Date().toISOString() };
  jobs.set(c.id, job);
  try {
    await runIdentity(c, {}, job);
    job.state = "done";
  } catch (err) {
    job.state = "error";
    job.error = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    job.finishedAt = new Date().toISOString();
  }
  return getLook(c);
}

async function runIdentity(c: Character, opts: { regenerate?: boolean; shots?: IdentityShot[] }, job: IdentityJob) {
  const look = await getLook(c);
  // 기본 캐릭터는 외형 파일도 이때 처음 쓴다
  if (c.creatorId === "system") await saveLook(c, look);
  const pack = await buildIdentityPack(subjectOf(c), look, {
    ...opts,
    onStep: (shot) => {
      job.step = shot;
    },
    onShot: async (shot, url) => {
      job.done.push(shot);
      await updateLook(c, (l) => ({ ...l, identity: { ...l.identity, [shot]: url } }));
    },
  });
  await updateLook(c, (l) => ({ ...l, identity: { ...l.identity, ...pack } }));
}
