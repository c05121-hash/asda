import "server-only";
import { Type } from "@google/genai";
import sharp from "sharp";
import { FACE_TYPES, FEATURES, MOODS, type FaceAnalysis, type FaceType, type Feature, type Mood } from "./compat";
import { getGemini, getModel } from "./gemini";

/** 올린 이미지를 WebP로 줄인다. 이미지가 아니면 null */
export async function normalizeImage(bytes: Buffer, max = 1080): Promise<Buffer | null> {
  try {
    // 100MB까지 받는 큰 원본도 열 수 있게 픽셀 수 제한을 넉넉히
    return await sharp(bytes, { limitInputPixels: 600_000_000 }).rotate().resize(max, max, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    return null;
  }
}

// 스키마 키는 영어로 받고 한국어 라벨로 옮긴다
const TYPE_KEYS: Record<string, FaceType> = { cat: "고양이상", fox: "여우상", dog: "강아지상", rabbit: "토끼상", bear: "곰상", deer: "사슴상", dino: "공룡상" };
const FEATURE_KEYS: Record<string, Feature> = {
  eyeTilt: "눈매 올라감",
  eyeSize: "눈 크기",
  definition: "이목구비 선명도",
  slimness: "얼굴 갸름함",
  softness: "인상 부드러움",
  babyface: "동안",
};
const MOOD_KEYS: Record<string, Mood> = { pure: "청순", chic: "시크", cute: "귀여움", mature: "성숙", sturdy: "듬직", warm: "따뜻함" };

const score = { type: Type.INTEGER, minimum: 0, maximum: 100 };
const group = (keys: string[]) => ({
  type: Type.OBJECT,
  properties: Object.fromEntries(keys.map((k) => [k, score])),
  required: keys,
});
const schema = {
  type: Type.OBJECT,
  properties: {
    isRealPhoto: { type: Type.BOOLEAN },
    isSingleHumanFace: { type: Type.BOOLEAN },
    types: group(Object.keys(TYPE_KEYS)),
    features: group(Object.keys(FEATURE_KEYS)),
    moods: group(Object.keys(MOOD_KEYS)),
    looks: score,
    summary: { type: Type.STRING },
  },
  required: ["isRealPhoto", "isSingleHumanFace", "types", "features", "moods", "looks", "summary"],
};

const PROMPT = `연애 시뮬레이션 게임의 캐릭터 메이킹 기능입니다. 플레이어가 자기 얼굴 사진을 올렸습니다.
한국에서 흔히 쓰는 '얼굴상' 분류로 이 얼굴의 인상을 게임용 수치로 정리하세요. 재미를 위한 추정이며 정답은 없습니다.
- isRealPhoto: 실제 카메라로 찍은 실존 인물의 사진이면 true. 그림, 애니메이션·웹툰풍, 3D 렌더, AI가 만든 캐릭터 일러스트, 이모지·아바타, 기본 프로필 이미지(이니셜·실루엣), 동물, 사물, 풍경이면 false.
- isSingleHumanFace: 사람 얼굴 한 명이 또렷이 보이면 true. 아니면 false.
- isRealPhoto나 isSingleHumanFace가 false면 나머지 값은 모두 0으로 두세요.
- types: 고양이상(cat), 여우상(fox), 강아지상(dog), 토끼상(rabbit), 곰상(bear), 사슴상(deer), 공룡상(dino) 각각 얼마나 가까운지 0~100. 가장 가까운 1~2개는 높게, 나머지는 낮게 차이가 나게.
- features: 눈매 올라감(eyeTilt), 눈 크기(eyeSize), 이목구비 선명도(definition), 얼굴 갸름함(slimness), 인상 부드러움(softness), 동안(babyface) 0~100.
- moods: 청순(pure), 시크(chic), 귀여움(cute), 성숙(mature), 듬직(sturdy), 따뜻함(warm) 0~100.
- looks: 게임 안 외모 점수 0~100. 평범한 일반인이 50 근처, 연예인급이 90 이상이 되도록 넓게 분포시키세요. 사진 보정·조명·각도도 감안합니다.
- summary: 한국어 한두 문장으로 인상 요약. 외모를 깎아내리는 표현은 쓰지 말 것.
인종·나이·성별 같은 민감한 속성은 추정하거나 언급하지 마세요.`;

/** 평가할 수 없는 사진: 실제 사람 사진이 아니거나, 얼굴이 한 명이 아닌 경우 */
export type FaceRejection = "not_photo" | "no_single_face";

export async function analyzeFace(image: Buffer): Promise<FaceAnalysis | FaceRejection> {
  const small = await sharp(image).resize(768, 768, { fit: "inside" }).jpeg({ quality: 85 }).toBuffer();
  const res = await getGemini().models.generateContent({
    model: getModel(),
    contents: [{ role: "user", parts: [{ inlineData: { mimeType: "image/jpeg", data: small.toString("base64") } }, { text: PROMPT }] }],
    config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.3 },
  });
  const d = JSON.parse(res.text ?? "{}");
  if (!d.isRealPhoto) return "not_photo";
  if (!d.isSingleHumanFace) return "no_single_face";
  const clamp = (n: unknown) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
  const map = <K extends string>(src: Record<string, unknown>, keys: Record<string, K>, all: readonly K[]) => {
    const out = Object.fromEntries(all.map((k) => [k, 0])) as Record<K, number>;
    for (const [en, ko] of Object.entries(keys)) out[ko] = clamp(src?.[en]);
    return out;
  };
  return {
    types: map(d.types, TYPE_KEYS, FACE_TYPES),
    features: map(d.features, FEATURE_KEYS, FEATURES),
    moods: map(d.moods, MOOD_KEYS, MOODS),
    looks: clamp(d.looks),
    summary: String(d.summary ?? "").slice(0, 300),
    analyzedAt: Date.now(),
  };
}

/** 내 게시물 사진에 사람이 얼마나 나오는지: full 전신, half 상반신, face 얼굴 위주, none 사람 없음(음식·풍경 등) */
export type PostShows = "full" | "half" | "face" | "none";

/**
 * 게시물 사진 분류. 모르는 사람이 '사진 보고' 연락하려면 피드에 사람이 나온 사진, 특히 전신 사진이 있어야 한다.
 * 실패하면 null (반응 계산에서 사람이 없는 사진처럼 다룬다).
 */
export async function classifyPostPhoto(image: Buffer): Promise<PostShows | null> {
  try {
    const small = await sharp(image).resize(512, 512, { fit: "inside" }).jpeg({ quality: 80 }).toBuffer();
    const res = await getGemini().models.generateContent({
      model: getModel(),
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: "image/jpeg", data: small.toString("base64") } },
            { text: "이 SNS 게시물 사진에 실제 사람이 얼마나 나오는지 고르세요. full: 한 사람의 전신(머리부터 무릎 아래까지)이 보임, half: 상반신, face: 얼굴 위주 셀카, none: 사람이 없거나 알아볼 수 없음(음식·풍경·물건·그림)." },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: { type: Type.OBJECT, properties: { shows: { type: Type.STRING, enum: ["full", "half", "face", "none"] } }, required: ["shows"] },
        temperature: 0,
        abortSignal: AbortSignal.timeout(30_000),
      },
    });
    const v = JSON.parse(res.text ?? "{}").shows;
    return v === "full" || v === "half" || v === "face" || v === "none" ? v : null;
  } catch (err) {
    console.error("게시물 사진 분류 실패", err instanceof Error ? err.message : err);
    return null;
  }
}
