import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { getGemini } from "./gemini";

/** 작업(예: 캐릭터 이미지 만들기) 단위의 취소 신호. 작업을 취소하면 그 작업의 이미지 요청이 바로 멈춘다 */
export const jobScope = new AsyncLocalStorage<{ signal: AbortSignal }>();
export class JobCancelled extends Error {
  constructor() {
    super("CANCELLED");
    this.name = "JobCancelled";
  }
}

// 이미지 API 호출을 한 줄로 세운다 (프로세스 전체에서 동시에 IMAGE_CONCURRENCY개, 기본 1·최대 4).
// 이미지 모델은 429(분당 한도)를 자주 돌려주므로 지수 백오프로 다시 시도하고,
// 그림 없이 글만 돌려주는 경우도 몇 번 다시 시도한다.

/**
 * 용도별 이미지 모델 (Vertex AI의 Nano Banana 계열).
 *  master: 기준 이미지(얼굴·체형 마스터)·프로필 → Nano Banana Pro (가장 품질이 높고 지시를 잘 따름)
 *  photo:  게시물·DM·셀카 → Nano Banana 2 (품질과 속도의 균형)
 *  bulk:   매일 자동으로 올리는 스토리처럼 많이 찍는 사진 → Nano Banana 2 Lite (싸고 빠름)
 * 환경 변수로 바꿀 수 있다. GEMINI_IMAGE_MODEL 하나만 두면 모든 용도에 그 모델을 쓴다 (예전 설정 호환).
 */
export type ImageTier = "master" | "photo" | "bulk";
const TIER_DEFAULT: Record<ImageTier, string> = { master: "gemini-3-pro-image", photo: "gemini-3.1-flash-image", bulk: "gemini-3.1-flash-lite-image" };
const TIER_ENV: Record<ImageTier, string> = { master: "GEMINI_IMAGE_MODEL_MASTER", photo: "GEMINI_IMAGE_MODEL_PHOTO", bulk: "GEMINI_IMAGE_MODEL_BULK" };

export function getImageModel(tier: ImageTier = "photo") {
  return process.env[TIER_ENV[tier]] || process.env.GEMINI_IMAGE_MODEL || TIER_DEFAULT[tier];
}

/**
 * 해상도(imageSize)를 고를 수 있는 모델인지. gemini-3 계열 이미지 모델만 1K·2K·4K를 받고,
 * gemini-2.5-flash-image는 이 값을 받지 않아 넣지 않는다 (3:4 기준 약 864×1184 고정)
 */
const supportsImageSize = (model: string) => /gemini-3.*image/i.test(model);

/**
 * 우선순위 (작을수록 먼저):
 *  1 사용자가 기다리는 DM 사진 · 2 새 캐릭터 프로필 · 3 당장 필요한 기준 이미지 · 4 피드·스토리 · 5 하이라이트·기타 배경
 * 오래 기다린 작업은 2분마다 한 단계씩 앞당겨서(에이징) 낮은 우선순위도 무한정 밀리지 않는다.
 */
export type ImagePriority = 1 | 2 | 3 | 4 | 5;
type Task = { run: () => Promise<void>; priority: number; enqueuedAt: number };
type CallStat = { tier: string; priority: number; ok: boolean; queueMs: number; gateMs: number; apiMs: number; backoffMs: number; tries: number; n429: number; totalMs: number; at: number; error?: string };
type QueueState = { active: number; waiting: Task[]; stamps?: number[]; cooldownUntil?: number; stats?: CallStat[] };

// 개발 서버의 HMR에도 큐가 하나만 있도록 globalThis에 둔다
const g = globalThis as unknown as { __darakImageQueue?: QueueState };
const q: QueueState = (g.__darakImageQueue ??= { active: 0, waiting: [] });

const concurrency = () => Math.max(1, Math.min(4, Number(process.env.IMAGE_CONCURRENCY) || 1));
const AGING_MS = 2 * 60_000;
const effective = (t: Task, now: number) => t.priority - Math.floor((now - t.enqueuedAt) / AGING_MS);

function pump() {
  while (q.active < concurrency() && q.waiting.length) {
    const now = Date.now();
    let best = 0;
    for (let i = 1; i < q.waiting.length; i++) {
      const a = effective(q.waiting[i], now);
      const b = effective(q.waiting[best], now);
      if (a < b || (a === b && q.waiting[i].enqueuedAt < q.waiting[best].enqueuedAt)) best = i;
    }
    const t = q.waiting.splice(best, 1)[0];
    q.active++;
    t.run().finally(() => {
      q.active--;
      pump();
    });
  }
}

/** 이미지 작업을 우선순위 줄에 넣고 차례가 오면 실행한다. urgent(true)는 우선순위 1 */
export function enqueueImage<T>(fn: () => Promise<T>, urgent: boolean | ImagePriority = false): Promise<T> {
  const priority = urgent === true ? 1 : urgent === false ? 4 : urgent;
  return new Promise<T>((resolve, reject) => {
    q.waiting.push({ run: () => fn().then(resolve, reject), priority, enqueuedAt: Date.now() });
    pump();
  });
}

// 분당 호출 수 제한(앱 자체 한도) + 한도 초과(429)가 나면 모두 같이 쉬기 (여러 요청이 한꺼번에 두드리지 않게)
const rpm = () => Math.max(1, Number(process.env.IMAGE_RPM) || 5);
async function rateGate() {
  for (;;) {
    const now = Date.now();
    if ((q.cooldownUntil ?? 0) > now) {
      await sleep(q.cooldownUntil! - now);
      continue;
    }
    q.stamps = (q.stamps ?? []).filter((t) => now - t < 60_000);
    if (q.stamps.length < rpm()) {
      q.stamps.push(now);
      return;
    }
    await sleep(60_000 - (now - q.stamps[0]) + 50);
  }
}

function record(s: CallStat) {
  (q.stats ??= []).push(s);
  if (q.stats.length > 300) q.stats.splice(0, q.stats.length - 300);
  console.log(`[image] ${s.ok ? "ok" : "fail"} tier=${s.tier} p=${s.priority} total=${s.totalMs}ms queue=${s.queueMs} gate=${s.gateMs} api=${s.apiMs} backoff=${s.backoffMs} tries=${s.tries} 429=${s.n429}${s.error ? ` err=${s.error}` : ""}`);
}

/** 대기열 상태와 최근 호출 통계 (대기열 대기·앱 RPM 대기·API 응답·429·백오프를 따로 잰다) */
export function queueStatus() {
  const st = q.stats ?? [];
  const avg = (k: keyof CallStat) => (st.length ? Math.round(st.reduce((a, s) => a + (s[k] as number), 0) / st.length) : 0);
  const byPriority = Object.fromEntries([1, 2, 3, 4, 5].map((p) => [p, q.waiting.filter((t) => t.priority === p).length]));
  return {
    active: q.active,
    waiting: q.waiting.length,
    waitingByPriority: byPriority,
    concurrency: concurrency(),
    rpm: rpm(),
    cooldownMs: Math.max(0, (q.cooldownUntil ?? 0) - Date.now()),
    recent: {
      calls: st.length,
      ok: st.filter((s) => s.ok).length,
      n429: st.reduce((a, s) => a + s.n429, 0),
      avgTotalMs: avg("totalMs"),
      avgQueueMs: avg("queueMs"),
      avgGateMs: avg("gateMs"),
      avgApiMs: avg("apiMs"),
      avgBackoffMs: avg("backoffMs"),
      avgTries: st.length ? +(st.reduce((a, s) => a + s.tries, 0) / st.length).toFixed(2) : 0,
    },
    last: st.slice(-20),
  };
}

export type InlinePart = { inlineData: { mimeType: string; data: string } };
export type TextPart = { text: string };

/** ms만큼 기다린다. 취소 신호가 오면 바로 깨어난다 */
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((r) => {
    const t = setTimeout(r, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), r()), { once: true });
  });
const retryable = (err: unknown) => {
  const s = (err as { status?: number }).status;
  const msg = String((err as Error)?.message ?? "");
  return s === 429 || s === 500 || s === 503 || isTimeout(err) || /RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded/i.test(msg);
};
const isTimeout = (err: unknown) => /TimeoutError|AbortError/.test(String((err as Error)?.name)) || /aborted|timed? ?out/i.test(String((err as Error)?.message ?? ""));
/** 이미지 API 한 번의 제한 시간. 응답이 끝내 안 오면 큐 자리를 영영 붙잡고 있어서 뒤의 모든 사진이 멈춘다 */
const callTimeout = () => Math.max(20_000, Number(process.env.IMAGE_TIMEOUT_MS) || 120_000);

export type ImageResult = { bytes: Buffer; model: string; tries: number; ms: number };

/** 이미지 모델이 안전 문제로 그림을 거절했을 때 (옷차림을 얌전하게 바꿔 다시 찍는다) */
export class ImageSafetyRefusal extends Error {
  constructor(public reason: string) {
    super(`IMAGE_SAFETY_REFUSAL: ${reason}`);
    this.name = "ImageSafetyRefusal";
  }
}
export const isSafetyRefusal = (err: unknown): err is ImageSafetyRefusal => err instanceof ImageSafetyRefusal || String((err as Error)?.message ?? "").startsWith("IMAGE_SAFETY_REFUSAL");
const SAFETY_REASONS = /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/i;

/**
 * 이미지 한 장 생성 (큐 + 백오프). 이미지들은 앞에, 글은 마지막에 넣는다.
 * hiRes: 나중에 잘라 낼 원본처럼 해상도가 중요할 때, 모델이 받는 가장 큰 크기로 만든다
 */
/**
 * 이미지 한 장 만들기. 시도마다 따로 줄을 서고, 백오프 기다림은 줄 밖에서 한다 (예전엔 90초 백오프 동안 실행 자리를 붙잡아 뒤의 DM 사진까지 멈췄다).
 * 한 장당 시도 횟수(IMAGE_RATE_RETRIES, 기본 5)와 전체 시간(IMAGE_TOTAL_MS, 기본 5분)을 넘기면 실패로 끝낸다.
 * 상위(품질 검사 재생성)는 이 함수를 다시 부르므로, 하위 재시도가 끝없이 겹치지 않게 전체 시간으로 묶는다.
 */
export async function generateImage(parts: (InlinePart | TextPart)[], aspectRatio: string, opts: { hiRes?: boolean; urgent?: boolean; tier?: ImageTier; priority?: ImagePriority } = {}): Promise<ImageResult> {
  // 작업 신호는 여기서(호출한 쪽의 문맥에서) 잡아 둔다: 줄에서 나중에 실행될 때는 문맥이 달라질 수 있다
  const cancelSignal = jobScope.getStore()?.signal;
  const model = getImageModel(opts.tier);
  const priority: ImagePriority = opts.priority ?? (opts.urgent ? 1 : opts.tier === "master" ? 2 : opts.tier === "bulk" ? 5 : 4);
  const imageConfig = { aspectRatio, ...(opts.hiRes && supportsImageSize(model) ? { imageSize: "2K" } : {}) };
  const start = Date.now();
  const maxTries = Math.max(1, Number(process.env.IMAGE_RATE_RETRIES) || 5);
  const deadline = start + Math.max(60_000, Number(process.env.IMAGE_TOTAL_MS) || 300_000);
  const stat: CallStat = { tier: opts.tier ?? "photo", priority, ok: false, queueMs: 0, gateMs: 0, apiMs: 0, backoffMs: 0, tries: 0, n429: 0, totalMs: 0, at: start };
  const done = (ok: boolean, error?: string) => record({ ...stat, ok, totalMs: Date.now() - start, ...(error ? { error } : {}) });
  let timeouts = 0;
  let empty = 0;
  for (let tries = 1; tries <= maxTries; tries++) {
    if (cancelSignal?.aborted) throw new JobCancelled();
    stat.tries = tries;
    const queued = Date.now();
    try {
      const res = await enqueueImage(async () => {
        stat.queueMs += Date.now() - queued;
        if (cancelSignal?.aborted) throw new JobCancelled();
        const g0 = Date.now();
        await rateGate();
        stat.gateMs += Date.now() - g0;
        const a0 = Date.now();
        try {
          if (process.env.IMAGE_DRY_RUN === "1") return await mockImageCall(aspectRatio);
          return await getGemini().models.generateContent({
            model,
            contents: [{ role: "user", parts }],
            config: { responseModalities: ["IMAGE"], imageConfig, abortSignal: AbortSignal.any([AbortSignal.timeout(callTimeout()), ...(cancelSignal ? [cancelSignal] : [])]) },
          });
        } finally {
          stat.apiMs += Date.now() - a0;
        }
      }, priority);
      const data = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
      if (data) {
        done(true);
        return { bytes: Buffer.from(data, "base64"), model, tries, ms: Date.now() - start };
      }
      const reason = String(res.candidates?.[0]?.finishReason ?? res.promptFeedback?.blockReason ?? "");
      console.warn("이미지 없음", reason);
      // 안전 거절은 같은 프롬프트로 다시 해도 거의 같으니 바로 알린다
      if (SAFETY_REASONS.test(reason)) throw new ImageSafetyRefusal(reason);
      if (++empty >= 3) break;
    } catch (err) {
      if (cancelSignal?.aborted || err instanceof JobCancelled) {
        done(false, "cancelled");
        throw new JobCancelled();
      }
      const is429 = (err as { status?: number }).status === 429 || /RESOURCE_EXHAUSTED/.test(String((err as Error)?.message));
      if (is429) stat.n429++;
      // 시간 초과는 두 번까지만 다시 해 본다 (계속 안 되면 기다리게 하지 말고 실패를 알린다)
      const giveUp = (isTimeout(err) && ++timeouts > 2) || isSafetyRefusal(err) || !retryable(err) || tries === maxTries;
      // 5초, 10초, 20초, 40초… (최대 60초) + 흔들기. 한도 초과면 다른 요청도 같이 쉰다
      const wait = Math.min(60_000, 5000 * 2 ** (tries - 1)) * (0.8 + Math.random() * 0.4);
      if (giveUp || Date.now() + wait > deadline) {
        done(false, String((err as Error)?.message ?? err).slice(0, 120));
        throw err;
      }
      if (is429) q.cooldownUntil = Math.max(q.cooldownUntil ?? 0, Date.now() + wait);
      console.warn(`이미지 API 한도·일시 오류, ${Math.round(wait / 1000)}초 뒤 다시 시도 (${tries}/${maxTries}) — 줄 밖에서 기다림`);
      const b0 = Date.now();
      await sleep(wait, cancelSignal);
      stat.backoffMs += Date.now() - b0;
    }
  }
  done(false, "NO_IMAGE");
  throw new Error("NO_IMAGE");
}

/**
 * 시험용 모의 이미지 API (IMAGE_DRY_RUN=1). 실제 호출 없이 회색 그림을 돌려준다.
 * IMAGE_MOCK_429=n: 처음 n번은 429(한도 초과)를 던진다 · IMAGE_MOCK_MS: 응답 지연(기본 300ms)
 */
const mock = globalThis as unknown as { __darakMock429?: number };
async function mockImageCall(aspectRatio: string) {
  await new Promise((r) => setTimeout(r, Number(process.env.IMAGE_MOCK_MS) || 300));
  const left = (mock.__darakMock429 ??= Number(process.env.IMAGE_MOCK_429) || 0);
  if (left > 0) {
    mock.__darakMock429 = left - 1;
    throw Object.assign(new Error("RESOURCE_EXHAUSTED (mock)"), { status: 429 });
  }
  const [w, h] = aspectRatio.split(":").map(Number);
  const sharp = (await import("sharp")).default;
  const png = await sharp({ create: { width: 96 * (w || 1), height: 96 * (h || 1), channels: 3, background: { r: 128, g: 128, b: 128 } } }).png().toBuffer();
  return { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: png.toString("base64") } }] } }] } as unknown as Awaited<ReturnType<ReturnType<typeof getGemini>["models"]["generateContent"]>>;
}

export const inlineWebp = (buf: Buffer, mimeType = "image/webp"): InlinePart => ({ inlineData: { mimeType, data: buf.toString("base64") } });
