import "server-only";
import { Type } from "@google/genai";
import sharp from "sharp";
import { rng } from "./compat";
import { getGemini, getModel } from "./gemini";

// 생성한 뒤에 기울이고 잘라 내는 구도.
// 이미지 모델은 얼굴을 프레임 밖으로 잘라 내는 초근접 구도를 잘 따르지 않는다.
// 그래서 얼굴이 다 나온 근접 셀카(원본)를 만들고 품질 검사도 원본으로 한 뒤,
// 얼굴 위치(두 눈·입)를 찾아 화면에서 기울이고 잘라 낸다. 얼굴을 못 찾으면 정해 둔 비율로 자른다.

export const POST_CROPS = ["eye-tilt"] as const;
export type PostCropKind = (typeof POST_CROPS)[number];

/** 0~1 비율, 왼쪽 위 기준 */
export type NormBox = { x: number; y: number; w: number; h: number };
export type FaceBoxes = { leftEye: NormBox; rightEye: NormBox; mouth: NormBox };
export type PostCropInfo = {
  kind: PostCropKind;
  /** 화면 기준 시계 방향(+) 회전 각도 */
  angle: number;
  /** 회전한 원본(크기 그대로) 안에서 잘라 낸 상자 (0~1) */
  box: NormBox;
  method: "face" | "fixed";
  face?: FaceBoxes;
  sourceSize: [number, number];
};

/* ───────── 얼굴 찾기 (Gemini, JSON) ───────── */

// Gemini가 익숙한 형식: [ymin, xmin, ymax, xmax], 0~1000
const box2d = { type: Type.ARRAY, items: { type: Type.INTEGER }, minItems: "4", maxItems: "4", description: "[ymin, xmin, ymax, xmax] normalized to 0-1000" };
const faceSchema = {
  type: Type.OBJECT,
  properties: {
    found: { type: Type.BOOLEAN, description: "true only if one main face with both eyes and the mouth is clearly visible" },
    leftEye: { ...box2d, description: "the eye on the LEFT side of the image: [ymin, xmin, ymax, xmax], 0-1000" },
    rightEye: { ...box2d, description: "the eye on the RIGHT side of the image: [ymin, xmin, ymax, xmax], 0-1000" },
    mouth: { ...box2d, description: "the lips: [ymin, xmin, ymax, xmax], 0-1000" },
  },
  required: ["found", "leftEye", "rightEye", "mouth"],
};

const toBox = (v: unknown): NormBox | null => {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const [y0, x0, y1, x1] = v.map((n) => Number(n) / 1000);
  if (![y0, x0, y1, x1].every((n) => Number.isFinite(n) && n >= -0.02 && n <= 1.02)) return null;
  if (x1 - x0 < 0.005 || y1 - y0 < 0.003) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};
const cx = (b: NormBox) => b.x + b.w / 2;
const cy = (b: NormBox) => b.y + b.h / 2;

/** 사진 속 주인공의 두 눈과 입 위치. 확실하지 않으면 null */
export async function detectFace(img: Buffer): Promise<FaceBoxes | null> {
  try {
    const small = await sharp(img).resize(768, 768, { fit: "inside" }).jpeg({ quality: 85 }).toBuffer();
    const res = await getGemini().models.generateContent({
      model: process.env.GEMINI_QA_MODEL || getModel(),
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: "image/jpeg", data: small.toString("base64") } },
            { text: "Find the main person's two eyes and lips in this photo. Return bounding boxes as [ymin, xmin, ymax, xmax] normalized to 0-1000 of the full image. leftEye is the eye on the left side of the image. Set found=false if the face, both eyes and the lips are not clearly visible." },
          ],
        },
      ],
      config: { responseMimeType: "application/json", responseSchema: faceSchema, temperature: 0 },
    });
    const d = JSON.parse(res.text ?? "{}");
    if (d.found !== true) return null;
    const leftEye = toBox(d.leftEye);
    const rightEye = toBox(d.rightEye);
    const mouth = toBox(d.mouth);
    if (!leftEye || !rightEye || !mouth) return null;
    // 입은 두 눈보다 아래, 두 눈은 좌우로 떨어져 있어야 한다
    if (cy(mouth) < (cy(leftEye) + cy(rightEye)) / 2 + 0.04 || cx(rightEye) - cx(leftEye) < 0.03) return null;
    return { leftEye, rightEye, mouth };
  } catch (err) {
    console.warn("얼굴 위치 찾기 실패", err instanceof Error ? err.message : err);
    return null;
  }
}

/* ───────── 자를 자리 정하기 ───────── */

type Px = { x: number; y: number };
type Rect = { left: number; top: number; width: number; height: number };

/** 원본 좌표 → 크기를 유지한 채(가장자리는 잘림) 중심 기준 시계 방향으로 돌린 좌표 */
function rotatePx(p: Px, W: number, H: number, deg: number): Px {
  const t = (deg * Math.PI) / 180;
  const dx = p.x - W / 2;
  const dy = p.y - H / 2;
  return { x: W / 2 + dx * Math.cos(t) - dy * Math.sin(t), y: H / 2 + dx * Math.sin(t) + dy * Math.cos(t) };
}

/** 돌린 좌표 → 원본 좌표 (돌리면서 생긴 빈 모서리를 피할 때) */
const unrotatePx = (p: Px, W: number, H: number, deg: number) => rotatePx(p, W, H, -deg);

/** 상자의 네 모서리가 모두 원본 그림 안에 있는지 (검은 빈 모서리가 안 들어가게) */
function insideSource(r: Rect, W: number, H: number, deg: number) {
  const corners = [
    { x: r.left, y: r.top },
    { x: r.left + r.width, y: r.top },
    { x: r.left, y: r.top + r.height },
    { x: r.left + r.width, y: r.top + r.height },
  ];
  return corners.every((c) => {
    const s = unrotatePx(c, W, H, deg);
    return s.x >= 0 && s.y >= 0 && s.x <= W && s.y <= H;
  });
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** 상자를 그림 안으로 넣고, 돌리면서 생긴 빈 모서리가 들어가면 중심을 기준으로 줄인다 (비율은 그대로) */
function fit(r: Rect, W: number, H: number, deg: number): Rect {
  let { left, top, width, height } = r;
  const s0 = Math.min(1, W / width, H / height);
  if (s0 < 1) {
    const mx = left + width / 2;
    const my = top + height / 2;
    width *= s0;
    height *= s0;
    left = mx - width / 2;
    top = my - height / 2;
  }
  for (let i = 0; i < 30; i++) {
    left = clamp(left, 0, W - width);
    top = clamp(top, 0, H - height);
    if (insideSource({ left, top, width, height }, W, H, deg)) break;
    const mx = left + width / 2;
    const my = top + height / 2;
    width *= 0.96;
    height *= 0.96;
    left = mx - width / 2;
    top = my - height / 2;
  }
  return { left, top, width, height };
}

/** 자른 부분을 사진 크기로 키우는 배율 상한. 넘으면 흐려 보여서, 원본이 작으면 덜 당겨 찍은 것처럼 남긴다 */
const MAX_UPSCALE = 2;

/**
 * eye-tilt 구도: 8~16도 기울이고(방향은 무작위), 더 크게 나온(가까운) 눈을 위쪽 1/3에,
 * 입술이 아래 가장자리에 걸려 조금 잘리게 자른다. ratio = 너비/높이 (셀카는 3:4), outH = 결과 사진 높이(px).
 * 원본이 작아 MAX_UPSCALE을 넘게 키워야 하면 상자를 키운다 (눈 위치는 그대로, 입술은 덜 잘린다).
 * 얼굴을 못 찾으면 손으로 맞춰 본 고정 값: 시계 방향 14도(PIL rotate(-14)), x 30%·y 14%에서 너비 62%.
 */
export function placeEyeTilt(face: FaceBoxes | null, W: number, H: number, seed: string, ratio = 3 / 4, outH = 1024): { angle: number; rect: Rect; method: "face" | "fixed" } {
  const r = rng(`postcrop:${seed}`);
  if (!face) {
    const angle = 14;
    const width = 0.62 * W;
    return { angle, method: "fixed", rect: fit({ left: 0.3 * W, top: 0.14 * H, width, height: width / ratio }, W, H, angle) };
  }
  // 기울기: 원래 고개 기울기(두 눈을 잇는 선)에 더해 최종 기울기가 8~28도가 되게.
  // 무작위 방향이 원래 기울기를 지워 거의 수평이 되면(또는 너무 기울면) 반대 방향으로
  const tiltNow = (Math.atan2((cy(face.rightEye) - cy(face.leftEye)) * H, (cx(face.rightEye) - cx(face.leftEye)) * W) * 180) / Math.PI;
  const mag = Math.round((8 + r() * 8) * 10) / 10;
  const dir = r() < 0.5 ? -1 : 1;
  const ok = (a: number) => Math.abs(tiltNow + a) >= 8 && Math.abs(tiltNow + a) <= 28;
  const angle = ok(dir * mag) || !ok(-dir * mag) ? dir * mag : -dir * mag;
  const area = (b: NormBox) => b.w * b.h;
  const mainLeft = area(face.leftEye) >= area(face.rightEye);
  const main = mainLeft ? face.leftEye : face.rightEye;
  const eye = rotatePx({ x: cx(main) * W, y: cy(main) * H }, W, H, angle);
  const mouth = rotatePx({ x: cx(face.mouth) * W, y: cy(face.mouth) * H }, W, H, angle);
  // 눈은 위에서 27%(위쪽 1/3), 입술 중심은 위에서 95% (아랫입술이 아래 가장자리에서 잘린다)
  const A = 0.27;
  const B = 0.95;
  const height = Math.min(H, Math.max((mouth.y - eye.y) / (B - A), outH / MAX_UPSCALE, 0.3 * H));
  const width = height * ratio;
  // 큰 눈이 왼쪽이면 다른 눈은 오른쪽 가장자리 쪽에서 잘리게 (반대도 같게)
  let left = eye.x - (mainLeft ? 0.4 : 0.6) * width;
  // 기울이면 입이 옆으로 밀리므로 입이 상자 안(15~85%)에 들어오게 옮긴다
  left = clamp(left, mouth.x - 0.85 * width, mouth.x - 0.15 * width);
  const top = eye.y - A * height;
  return { angle, method: "face", rect: fit({ left, top, width, height }, W, H, angle) };
}

/** 원본을 돌리고(쌍입방 보간, 크기 유지) 잘라서 out 크기로 */
export async function applyPostCrop(kind: PostCropKind, source: Buffer, out: [number, number], seed: string, face?: FaceBoxes | null): Promise<{ bytes: Buffer; info: PostCropInfo }> {
  const meta = await sharp(source).metadata();
  const W = meta.width ?? out[0];
  const H = meta.height ?? out[1];
  const found = face === undefined ? await detectFace(source) : face;
  const plan = placeEyeTilt(found, W, H, `${kind}:${seed}`, out[0] / out[1], out[1]);
  const t = (plan.angle * Math.PI) / 180;
  // 화면 기준 시계 방향 회전 (y가 아래로 커지는 좌표). 결과 캔버스는 넓어지므로 가운데 W×H가 '크기 유지' 회전이다
  const rotated = await sharp(source)
    .removeAlpha()
    .affine(
      [
        [Math.cos(t), -Math.sin(t)],
        [Math.sin(t), Math.cos(t)],
      ],
      { background: "#000000", interpolator: sharp.interpolators.bicubic },
    )
    .raw()
    .toBuffer({ resolveWithObject: true });
  const ox = (rotated.info.width - W) / 2;
  const oy = (rotated.info.height - H) / 2;
  const rc = plan.rect;
  const extract = {
    left: Math.max(0, Math.round(ox + rc.left)),
    top: Math.max(0, Math.round(oy + rc.top)),
    width: Math.round(rc.width),
    height: Math.round(rc.height),
  };
  extract.width = Math.min(extract.width, rotated.info.width - extract.left);
  extract.height = Math.min(extract.height, rotated.info.height - extract.top);
  const raw = { width: rotated.info.width, height: rotated.info.height, channels: rotated.info.channels };
  const bytes = await sharp(rotated.data, { raw }).extract(extract).resize(out[0], out[1], { fit: "cover", kernel: "lanczos3" }).webp({ quality: 86 }).toBuffer();
  return {
    bytes,
    info: {
      kind,
      angle: plan.angle,
      box: { x: rc.left / W, y: rc.top / H, w: rc.width / W, h: rc.height / H },
      method: plan.method,
      ...(found ? { face: found } : {}),
      sourceSize: [W, H],
    },
  };
}
