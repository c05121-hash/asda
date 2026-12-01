import "server-only";
import { Type } from "@google/genai";
import sharp from "sharp";
import { getGemini, getModel } from "./gemini";
import { QA_KEYS, type QaKey, type QaResult, type ShotKind } from "./lookTypes";

// 생성된 사진의 품질 검사. Gemini 비전 모델이 0~10점으로 매긴 추정치일 뿐이다.
// (실제 나이·키·몸무게를 잰 값이 아니다.) 점수가 낮으면 고칠 점(fix)을 다음 생성에 붙인다.

const WEIGHT: Record<QaKey, number> = {
  identity: 3,
  ageStyle: 2,
  faceStructure: 1.5,
  bodyProportion: 1.5,
  outfitMatch: 1,
  hairMatch: 1,
  composition: 1.5,
  smartphoneFeel: 2,
  notCommercial: 2,
  anatomy: 2,
  hands: 1.5,
  mirror: 1.5,
  context: 1,
  noText: 1.5,
  renderStyle: 2,
  handLogic: 1.5,
  cleanDetails: 1,
  cameraHolder: 2,
  appeal: 2.5,
};
// 이 점수 아래면 다시 만든다
const CRITICAL: Partial<Record<QaKey, number>> = { identity: 6, ageStyle: 7, hairMatch: 6, notCommercial: 5, smartphoneFeel: 5, anatomy: 5, hands: 4, noText: 6, renderStyle: 6, mirror: 5, composition: 5, handLogic: 6, cleanDetails: 5, cameraHolder: 6, appeal: 5 };

const DESCRIPTION: Record<QaKey, string> = {
  identity: "Same person as the identity reference (face geometry, eyes, nose, lips, jaw, skin tone, marks; for a cropped face judge hair, build and visible features). -1 if no identity reference was given.",
  ageStyle: "Looks and is styled like the stated age and life stage (not aged-up, not childlike).",
  faceStructure: "Face matches the described face structure; natural asymmetry, not a generic doll face. -1 if no face visible.",
  bodyProportion: "Body proportions/build match the described body (not elongated legs, consistent frame). -1 if body not visible.",
  outfitMatch: "Clothing matches the described current outfit, with no item duplicated (e.g. wearing a jacket while also holding a second copy of it). -1 if no outfit was specified or clothing is not visible.",
  hairMatch: "Hair matches HAIR and the identity reference: same color shade (not lighter, darker, redder or more orange), same bangs (present/absent and type), parting, length and texture. Be strict. -1 if hair not visible.",
  composition: "Matches the requested photo type and camera setup (e.g. top-down self-taken, mirror selfie, friend-taken full body).",
  smartphoneFeel: "Looks like a real smartphone photo an ordinary person took (or for 2D: a casual SNS moment), with natural imperfections.",
  notCommercial: "NOT an ad, stock photo, fashion editorial, studio shoot or professional model pose. 10 = clearly a personal phone photo. A pretty person, good makeup or a flattering selfie filter is NOT a reason to lower this score — judge only the photo setup.",
  anatomy: "Anatomy is correct (limbs, neck, posture, proportions). COUNT THE ARMS: trace every visible arm and hand back to a shoulder. The character has exactly two arms, one per shoulder. If two arms/hands attach to the same shoulder or side (e.g. an outstretched selfie arm AND a V-sign hand both from her right side), or there is an extra hand, arm or finger set, score 0.",
  hands: "Hands and fingers are correct (5 fingers, natural grip), and no extra or disembodied hand. -1 if no hands visible.",
  mirror: "Mirror reflection is physically correct (phone and hand in the reflection, orientation). -1 if not a mirror shot.",
  context: "Background/location/time match the described context.",
  noText: "No readable text, captions, watermarks, logos, borders or circular frames/masks. 10 = none.",
  renderStyle: "Rendering style matches the requirement (photorealistic vs the fixed 2D art style) and the identity reference's style.",
  handLogic: "Hands are physically possible for who holds the camera (see HAND RULE): count the character's visible hands; if the character holds the phone, at most one OTHER hand may be visible and the phone is only visible in a mirror reflection. -1 if there is no HAND RULE.",
  cleanDetails: "No stray cords, strings, loose drawstrings or dangling straps on the clothes; no duplicated garments; background people do NOT wear the character's distinctive outfit items (same cap, jacket or bag).",
  cameraHolder: "Who appears to hold the camera matches CAMERA HOLDER: a self-taken shot must read as taken by the character herself (front camera at arm's length, her reflection holding the phone, or her own raised arm for a top-down shot) — not by a third person, tripod or drone; a friend-taken shot must read as taken by someone else. -1 if there is no CAMERA HOLDER.",
  appeal: "How well the face reaches APPEARANCE LEVEL. Be strict about attractiveness: for a 'high' level, 10 = a striking face at the level of a top Korean idol visual or a very popular Korean influencer, 7 = clearly pretty but not striking, 5 or below = ordinary, plain, wide-faced, dull or passport-photo-like; also judge whether the face type described in FACE (cat/fox/puppy/bunny/deer…) clearly reads. For a 'plain' level, judge that it is plain but neat. Still a real person, not a doll, wax figure or CGI face. -1 if the face is not visible.",
};

const schema = {
  type: Type.OBJECT,
  properties: {
    scores: {
      type: Type.OBJECT,
      properties: Object.fromEntries(QA_KEYS.map((k) => [k, { type: Type.INTEGER, description: DESCRIPTION[k] }])),
      required: [...QA_KEYS],
    },
    issues: { type: Type.ARRAY, items: { type: Type.STRING }, maxItems: "6" },
    fix: { type: Type.STRING, description: "One short English instruction (max 60 words) for the image model to fix the most important problems on the next attempt. Empty if nothing to fix." },
    apparentAge: { type: Type.STRING, description: "Rough impression like 'looks early 20s' (an estimate, not a measurement)" },
    bangsMismatch: { type: Type.BOOLEAN, description: "true if the visible hair has bangs/fringe when HAIR says none, or lacks the bangs HAIR requires, or the bang type clearly differs. false if hair not visible." },
    hairColorShift: { type: Type.BOOLEAN, description: "true if the hair color is a different shade from HAIR / the identity reference (one shade or more lighter, darker, redder, more orange or ashier). false if hair not visible." },
    unwantedHeadwear: { type: Type.BOOLEAN, description: "true if the character wears a hat, cap, beanie, face mask or sunglasses that OUTFIT lists as NOT worn (or none was listed)." },
    explicit: {
      type: Type.BOOLEAN,
      description:
        "true if the image shows nudity, exposed nipples or genitals, see-through clothing revealing them, an underwear-only photo, a sexual act or a sexualized pose, or a person who looks like a minor in revealing clothing. A low neckline with visible cleavage, a bikini at a beach/pool or a sports bra at the gym is NOT explicit by itself.",
    },
  },
  required: ["scores", "issues", "fix", "apparentAge", "bangsMismatch", "hairColorShift", "unwantedHeadwear", "explicit"],
};

export type QaExpect = {
  kind: ShotKind | "identity";
  /** 무엇을 요청했는지 짧게 (영어) */
  request: string;
  age: number;
  renderStyle: "realistic" | "anime";
  artStyle?: string;
  face?: string;
  body?: string;
  hair?: string;
  outfit?: string;
  context?: string;
  /** 누가 폰을 들고 있는지에 따른 손 규칙 (셀카·거울·항공샷). 없으면 손 논리 항목은 해당 없음 */
  handRule?: string;
  /** 누가 찍었어야 하는지 (스스로/친구/1인칭) */
  cameraHolder?: string;
  /** 외모 수준 설명 */
  appeal?: string;
  /** 이번 사진의 화장 (쌩얼이면 화장이 없는 게 맞다) */
  makeup?: string;
  /** 이번 사진의 옷차림 지시 (과감한 캐릭터의 노출 포함) */
  styling?: string;
};

const NA: Partial<Record<ShotKind | "identity", QaKey[]>> = {
  daily: ["identity", "faceStructure", "bodyProportion", "hairMatch", "mirror"],
  selfie: ["mirror", "bodyProportion"],
  night: ["mirror"],
  ootd_top: ["mirror", "faceStructure"],
  friend: ["mirror"],
  profile: [],
  identity: ["mirror", "outfitMatch"],
};

/** 여러 번 만든 것 중 고를 때 쓰는 점수: 꼭 지켜야 할 항목(구도·나이·얼굴 등)을 어긴 만큼 크게 깎는다 */
export function qaRank(qa: QaResult | null | undefined): number {
  if (!qa) return 0;
  let v = qa.overall;
  for (const [k, min] of Object.entries(CRITICAL)) {
    const s = qa.scores[k as QaKey];
    if (s != null && s < (min as number)) v -= 25;
  }
  // 노출 문제는 절대 고르지 않는다
  if (qa.flags?.includes("explicit")) v -= 200;
  return v - (qa.flags?.length ?? 0) * 25;
}

export function qaThreshold() {
  return Math.max(0, Math.min(100, Number(process.env.IMAGE_QA_MIN) || 70));
}

/** 생성된 이미지를 검사한다. 실패하면 error를 담아 통과로 돌려준다 (검사 때문에 사진을 못 보내지 않게) */
export async function checkPhoto(image: Buffer, identityRefs: Buffer[], expect: QaExpect): Promise<QaResult> {
  const checkedAt = new Date().toISOString();
  // 시험용 모의 모드: 품질 검사 모델을 부르지 않고 통과로 본다
  if (process.env.IMAGE_DRY_RUN === "1") return { scores: {}, overall: 90, pass: true, issues: [], fix: "", checkedAt };
  try {
    const small = (b: Buffer) => sharp(b).resize(640, 640, { fit: "inside" }).jpeg({ quality: 82 }).toBuffer();
    const refs = await Promise.all(identityRefs.slice(0, 2).map(small));
    const img = await small(image);
    const parts = [
      ...refs.map((r) => ({ inlineData: { mimeType: "image/jpeg", data: r.toString("base64") } })),
      { inlineData: { mimeType: "image/jpeg", data: img.toString("base64") } },
      {
        text: `You are a strict quality checker for a game that generates photos of FICTIONAL adult characters.
${refs.length ? `The first ${refs.length} image(s) are the character's IDENTITY REFERENCE. The LAST image is the generated photo to check.` : "There is no identity reference; the single image is the generated photo to check."}
Score each criterion 0-10 (10 = perfect). Use -1 only where the criterion says so. Be critical: ad-like, studio-like, model-like or aged-up results must score low on notCommercial/smartphoneFeel/ageStyle.
REQUEST: ${expect.request}
STATED AGE: ${expect.age} (judge only the visual impression; this is an estimate, not a measurement)
REQUIRED RENDERING: ${expect.renderStyle === "anime" ? `2D illustration, fixed art style: ${expect.artStyle ?? "anime"}` : "photorealistic smartphone photo"}
${expect.face ? `FACE: ${expect.face}\n` : ""}${expect.body ? `BODY: ${expect.body}\n` : ""}${expect.hair ? `HAIR: ${expect.hair}\n` : ""}${expect.outfit ? `OUTFIT: ${expect.outfit}\n` : ""}${expect.context ? `CONTEXT: ${expect.context}\n` : ""}${expect.handRule ? `HAND RULE: ${expect.handRule}\n` : ""}${expect.cameraHolder ? `CAMERA HOLDER: ${expect.cameraHolder}\n` : ""}${expect.appeal ? `APPEARANCE LEVEL: ${expect.appeal}\n` : ""}${expect.makeup ? `EXPECTED MAKEUP: ${expect.makeup} (makeup differences alone are not an identity mismatch)\n` : ""}${expect.styling ? `OUTFIT STYLING: ${expect.styling} (if it allows a low neckline, visible cleavage is intended and not an issue by itself)\n` : ""}
List concrete issues (short English). Give one fix instruction for the image model.`,
      },
    ];
    const res = await getGemini().models.generateContent({
      model: process.env.GEMINI_QA_MODEL || getModel(),
      contents: [{ role: "user", parts }],
      // 응답이 끝내 안 오면 사진 전체가 멈추므로 시간 제한 (넘으면 검사 실패로 처리된다)
      config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2, abortSignal: AbortSignal.timeout(60_000) },
    });
    const d = JSON.parse(res.text ?? "{}");
    const na = new Set<QaKey>(NA[expect.kind] ?? []);
    if (!refs.length) na.add("identity");
    if (expect.kind !== "mirror" && expect.kind !== "ootd_full") na.add("mirror");
    if (!expect.outfit) na.add("outfitMatch");
    if (!expect.handRule) na.add("handLogic");
    if (!expect.cameraHolder) na.add("cameraHolder");
    if (!expect.appeal) na.add("appeal");
    const scores: Partial<Record<QaKey, number | null>> = {};
    let sum = 0;
    let wsum = 0;
    for (const k of QA_KEYS) {
      const v = Number(d.scores?.[k]);
      if (na.has(k) || !Number.isFinite(v) || v < 0) {
        scores[k] = null;
        continue;
      }
      const s = Math.max(0, Math.min(10, Math.round(v)));
      scores[k] = s;
      sum += s * WEIGHT[k];
      wsum += WEIGHT[k];
    }
    // 머리(앞머리·색)와 원치 않는 모자는 점수와 별개로 반드시 다시 만든다
    const flags: string[] = [];
    if (!na.has("hairMatch") && scores.hairMatch != null) {
      if (d.bangsMismatch === true) flags.push("bangsMismatch");
      if (d.hairColorShift === true) flags.push("hairColorShift");
      if (flags.length) {
        sum -= (scores.hairMatch - Math.min(scores.hairMatch, 4)) * WEIGHT.hairMatch;
        scores.hairMatch = Math.min(scores.hairMatch, 4);
      }
    }
    if (d.unwantedHeadwear === true && expect.outfit) flags.push("unwantedHeadwear");
    if (d.explicit === true) flags.push("explicit");
    const overall = wsum ? Math.round((sum / wsum) * 10) : 0;
    const critical = flags.length > 0 || Object.entries(CRITICAL).some(([k, min]) => scores[k as QaKey] != null && (scores[k as QaKey] as number) < (min as number));
    return {
      scores,
      overall,
      pass: overall >= qaThreshold() && !critical,
      issues: (d.issues ?? []).map(String).slice(0, 6),
      fix: String(d.fix ?? "").slice(0, 500),
      apparentAge: String(d.apparentAge ?? "").slice(0, 60),
      ...(flags.length ? { flags } : {}),
      checkedAt,
    };
  } catch (err) {
    console.error("품질 검사 실패", err instanceof Error ? err.message : err);
    return { scores: {}, overall: 0, pass: true, issues: [], fix: "", checkedAt, error: "QA_FAILED" };
  }
}

/**
 * 정면 마스터 후보 여러 장을 한 번에 보여 주고 외모 순서를 매긴다.
 * 한 장씩 점수를 매기면 모두 10점을 주어 고르지 못하므로, 나란히 비교해 순위를 받는다.
 * 실패하면 null (호출한 쪽이 개별 점수로 고른다)
 */
export async function rankCandidates(images: Buffer[], expect: { face: string; appeal?: string; vibe?: string }): Promise<number[] | null> {
  if (images.length < 2 || process.env.IMAGE_DRY_RUN === "1") return images.map((_, i) => i);
  try {
    const parts = [
      ...images.map((b) => ({ inlineData: { mimeType: "image/webp", data: b.toString("base64") } })),
      {
        text: `These ${images.length} images (numbered 1 to ${images.length} in order) are candidate master photos of the same FICTIONAL adult Korean woman for a game. Rank them from best to worst.
Most important: which face is the most attractive and striking — the level of a top Korean idol visual or a very popular Korean influencer — with a small, delicate face that is not wide, and that clearly shows the intended face type and mood. Then: natural real-person skin and eyes (not doll-like, waxy or CGI), correct anatomy and hands, matches the description. Any image where a phone or camera is visible goes to the bottom of the ranking.
FACE: ${expect.face}
${expect.appeal ? `APPEARANCE LEVEL: ${expect.appeal}\n` : ""}${expect.vibe ? `MOOD: ${expect.vibe}\n` : ""}Return the order as image numbers.`,
      },
    ];
    const res = await getGemini().models.generateContent({
      model: process.env.GEMINI_QA_MODEL || getModel(),
      contents: [{ role: "user", parts }],
      config: {
        responseMimeType: "application/json",
        responseSchema: { type: Type.OBJECT, properties: { order: { type: Type.ARRAY, items: { type: Type.INTEGER } }, reason: { type: Type.STRING } }, required: ["order"] },
        temperature: 0,
        abortSignal: AbortSignal.timeout(60_000),
      },
    });
    const d = JSON.parse(res.text ?? "{}");
    const order = (d.order ?? []).map((n: unknown) => Number(n) - 1).filter((i: number) => Number.isInteger(i) && i >= 0 && i < images.length);
    const seen = new Set<number>();
    const uniq = order.filter((i: number) => (seen.has(i) ? false : (seen.add(i), true)));
    for (let i = 0; i < images.length; i++) if (!seen.has(i)) uniq.push(i);
    console.log("[마스터 비교]", uniq.map((i: number) => i + 1).join(" > "), "—", String(d.reason ?? "").slice(0, 160));
    return uniq;
  } catch (err) {
    console.error("후보 비교 실패", err instanceof Error ? err.message : err);
    return null;
  }
}
