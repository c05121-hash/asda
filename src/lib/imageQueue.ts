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

type Task = { run: () => Promise<void> };
type QueueState = { active: number; waiting: Task[]; stamps?: number[]; cooldownUntil?: number };

// 개발 서버의 HMR에도 큐가 하나만 있도록 globalThis에 둔다
const g = globalThis as unknown as { __darakImageQueue?: QueueState };
const q: QueueState = (g.__darakImageQueue ??= { active: 0, waiting: [] });

const concurrency = () => Math.max(1, Math.min(4, Number(process.env.IMAGE_CONCURRENCY) || 1));

function pump() {
  while (q.active < concurrency() && q.waiting.length) {
    const t = q.waiting.shift()!;
    q.active++;
    t.run().finally(() => {
      q.active--;
      pump();
    });
  }
}

/** 이미지 작업을 큐에 넣고 차례가 오면 실행한다. urgent(DM 사진)는 줄 맨 앞에 선다 */
export function enqueueImage<T>(fn: () => Promise<T>, urgent = false): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const task = { run: () => fn().then(resolve, reject) };
    if (urgent) q.waiting.unshift(task);
    else q.waiting.push(task);
    pump();
  });
}

// 분당 호출 수 제한 + 한도 초과(429)가 나면 모두 같이 쉬기 (여러 요청이 한꺼번에 두드리지 않게)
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

export function queueStatus() {
  return { active: q.active, waiting: q.waiting.length, concurrency: concurrency() };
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
export async function generateImage(parts: (InlinePart | TextPart)[], aspectRatio: string, opts: { hiRes?: boolean; urgent?: boolean; tier?: ImageTier } = {}): Promise<ImageResult> {
  // 작업 신호는 여기서(호출한 쪽의 문맥에서) 잡아 둔다: 줄에서 나중에 실행될 때는 문맥이 달라질 수 있다
  const cancelSignal = jobScope.getStore()?.signal;
  return enqueueImage(async () => {
    if (cancelSignal?.aborted) throw new JobCancelled();
    const model = getImageModel(opts.tier);
    const imageConfig = { aspectRatio, ...(opts.hiRes && supportsImageSize(model) ? { imageSize: "2K" } : {}) };
    const start = Date.now();
    const maxTries = Math.max(1, Number(process.env.IMAGE_RATE_RETRIES) || 8);
    let timeouts = 0;
    let empty = 0;
    for (let tries = 1; tries <= maxTries; tries++) {
      try {
        if (cancelSignal?.aborted) throw new JobCancelled();
        await rateGate();
        const res = await getGemini().models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: { responseModalities: ["IMAGE"], imageConfig, abortSignal: AbortSignal.any([AbortSignal.timeout(callTimeout()), ...(cancelSignal ? [cancelSignal] : [])]) },
        });
        const data = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
        if (data) return { bytes: Buffer.from(data, "base64"), model, tries, ms: Date.now() - start };
        const reason = String(res.candidates?.[0]?.finishReason ?? res.promptFeedback?.blockReason ?? "");
        console.warn("이미지 없음", reason);
        // 안전 거절은 같은 프롬프트로 다시 해도 거의 같으니 바로 알린다
        if (SAFETY_REASONS.test(reason)) throw new ImageSafetyRefusal(reason);
        if (++empty >= 3) break;
      } catch (err) {
        if (cancelSignal?.aborted) throw new JobCancelled();
        // 시간 초과는 두 번까지만 다시 해 본다 (계속 안 되면 기다리게 하지 말고 실패를 알린다)
        if (isTimeout(err) && ++timeouts > 2) throw err;
        if (isSafetyRefusal(err) || !retryable(err) || tries === maxTries) throw err;
        // 5초, 10초, 20초, 40초… (최대 90초) + 흔들기. 한도 초과면 다른 요청도 같이 쉰다
        const wait = Math.min(90_000, 5000 * 2 ** (tries - 1)) * (0.8 + Math.random() * 0.4);
        if ((err as { status?: number }).status === 429 || /RESOURCE_EXHAUSTED/.test(String((err as Error)?.message))) q.cooldownUntil = Math.max(q.cooldownUntil ?? 0, Date.now() + wait);
        console.warn(`이미지 API 한도·일시 오류, ${Math.round(wait / 1000)}초 뒤 다시 시도 (${tries}/${maxTries})`);
        await sleep(wait, cancelSignal);
        if (cancelSignal?.aborted) throw new JobCancelled();
      }
    }
    throw new Error("NO_IMAGE");
  }, opts.urgent);
}

export const inlineWebp = (buf: Buffer, mimeType = "image/webp"): InlinePart => ({ inlineData: { mimeType, data: buf.toString("base64") } });
