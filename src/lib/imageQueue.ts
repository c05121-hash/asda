import "server-only";
import { getGemini } from "./gemini";

// 이미지 API 호출을 한 줄로 세운다 (프로세스 전체에서 동시에 IMAGE_CONCURRENCY개, 기본 1·최대 4).
// 이미지 모델은 429(분당 한도)를 자주 돌려주므로 지수 백오프로 다시 시도하고,
// 그림 없이 글만 돌려주는 경우도 몇 번 다시 시도한다.

export function getImageModel() {
  return process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
}

/**
 * 해상도(imageSize)를 고를 수 있는 모델인지. gemini-3 계열 이미지 모델만 1K·2K·4K를 받고,
 * gemini-2.5-flash-image는 이 값을 받지 않아 넣지 않는다 (3:4 기준 약 864×1184 고정)
 */
const supportsImageSize = (model: string) => /gemini-3.*image/i.test(model);

type Task = { run: () => Promise<void> };
type QueueState = { active: number; waiting: Task[] };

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

/** 이미지 작업을 큐에 넣고 차례가 오면 실행한다 */
export function enqueueImage<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    q.waiting.push({
      run: () => fn().then(resolve, reject),
    });
    pump();
  });
}

export function queueStatus() {
  return { active: q.active, waiting: q.waiting.length, concurrency: concurrency() };
}

export type InlinePart = { inlineData: { mimeType: string; data: string } };
export type TextPart = { text: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const retryable = (err: unknown) => {
  const s = (err as { status?: number }).status;
  const msg = String((err as Error)?.message ?? "");
  return s === 429 || s === 500 || s === 503 || /RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded/i.test(msg);
};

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
export async function generateImage(parts: (InlinePart | TextPart)[], aspectRatio: string, opts: { hiRes?: boolean } = {}): Promise<ImageResult> {
  return enqueueImage(async () => {
    const model = getImageModel();
    const imageConfig = { aspectRatio, ...(opts.hiRes && supportsImageSize(model) ? { imageSize: "4K" } : {}) };
    const start = Date.now();
    const maxTries = Math.max(1, Number(process.env.IMAGE_RATE_RETRIES) || 6);
    let empty = 0;
    for (let tries = 1; tries <= maxTries; tries++) {
      try {
        const res = await getGemini().models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: { responseModalities: ["IMAGE"], imageConfig },
        });
        const data = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
        if (data) return { bytes: Buffer.from(data, "base64"), model, tries, ms: Date.now() - start };
        const reason = String(res.candidates?.[0]?.finishReason ?? res.promptFeedback?.blockReason ?? "");
        console.warn("이미지 없음", reason);
        // 안전 거절은 같은 프롬프트로 다시 해도 거의 같으니 바로 알린다
        if (SAFETY_REASONS.test(reason)) throw new ImageSafetyRefusal(reason);
        if (++empty >= 3) break;
      } catch (err) {
        if (isSafetyRefusal(err) || !retryable(err) || tries === maxTries) throw err;
        // 5초, 10초, 20초, 40초… (최대 60초) + 흔들기
        const wait = Math.min(60_000, 5000 * 2 ** (tries - 1)) * (0.8 + Math.random() * 0.4);
        console.warn(`이미지 API 한도·일시 오류, ${Math.round(wait / 1000)}초 뒤 다시 시도 (${tries}/${maxTries})`);
        await sleep(wait);
      }
    }
    throw new Error("NO_IMAGE");
  });
}

export const inlineWebp = (buf: Buffer, mimeType = "image/webp"): InlinePart => ({ inlineData: { mimeType, data: buf.toString("base64") } });
