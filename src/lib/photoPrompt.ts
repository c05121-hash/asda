// 사진 한 장을 위한 프롬프트를 캐릭터·사진 종류·지금 상황으로 채운다.
// 목표: 광고·화보·스톡 사진이 아니라, 한국 인스타에 평범한 사람이 폰으로 올린 사진.

import { jobKindOf, signalsOf, type JobKind } from "./lookGen";
import type { ArtStyle, IdentityShot, Look, LookBasics, ProfilePicType, ShotKind, WardrobeItem } from "./lookTypes";
import type { RefCard } from "./references";

export type PromptSubject = Pick<LookBasics, "name" | "age" | "gender" | "job" | "hobbies" | "description" | "personality">;

export type PromptSituation = {
  activityEn: string;
  activityKo: string;
  indoor: boolean;
  mode: "out" | "work" | "workout" | "home";
  weatherEn: string;
  timeEn: string;
  items: WardrobeItem[];
};

export type PromptRef = { role: "identity" | "outfit"; label: string };

export type PromptInput = {
  kind: ShotKind;
  /** 스토리일 때 어떤 구도로 찍는지 */
  base?: Exclude<ShotKind, "story">;
  subject: PromptSubject;
  look: Look;
  situation: PromptSituation;
  /** 대화 모델이나 피드 계획이 정한 장면 (영어) */
  scene?: string;
  cards: { composition: RefCard | null; style: RefCard | null };
  /** 첨부한 이미지 순서대로 */
  refs: PromptRef[];
  /** 품질 검사가 돌려준 고칠 점 */
  fix?: string;
  /** ootd_full이 거울인지 친구가 찍은 건지 */
  variant?: "mirror" | "friend";
  profileType?: ProfilePicType;
};

export const SHOT_SPEC: Record<ShotKind, { aspect: string; size: [number, number] }> = {
  profile: { aspect: "1:1", size: [640, 640] },
  selfie: { aspect: "3:4", size: [768, 1024] },
  mirror: { aspect: "3:4", size: [768, 1024] },
  ootd_top: { aspect: "3:4", size: [768, 1024] },
  ootd_full: { aspect: "3:4", size: [768, 1024] },
  night: { aspect: "3:4", size: [768, 1024] },
  daily: { aspect: "3:4", size: [768, 1024] },
  friend: { aspect: "3:4", size: [768, 1024] },
  story: { aspect: "9:16", size: [720, 1280] },
};

/** 사진 종류별로 첨부할 기준 이미지 (앞쪽이 우선, 최대 2장) */
export function identityShotsFor(kind: ShotKind, opts: { base?: ShotKind; profileType?: ProfilePicType; variant?: "mirror" | "friend" } = {}): IdentityShot[] {
  const k = kind === "story" ? (opts.base ?? "selfie") : kind;
  if (k === "profile") return opts.profileType === "mood_no_face" ? ["upper"] : opts.profileType === "friend_taken" || opts.profileType === "travel" ? ["front", "full"] : ["threeQuarter", "front"];
  if (k === "selfie" || k === "night") return ["front", "threeQuarter"];
  if (k === "mirror") return ["front", "upper"];
  if (k === "ootd_top") return ["full", "front"];
  if (k === "ootd_full" || k === "friend") return ["full", "front"];
  return [];
}

const ART_STYLE_EN: Record<ArtStyle, string> = {
  korean_webtoon: "Korean webtoon style: clean thin line art, flat cel shading with soft gradients, semi-realistic adult proportions, slightly enlarged expressive eyes with simple highlights, digital webtoon coloring",
  japanese_anime: "Japanese TV-anime style: crisp line art, two-tone cel shading, large eyes with layered highlights, anime hair clumps, adult proportions",
  semi_realistic: "semi-realistic digital illustration: painterly rendering, realistic proportions and lighting, soft visible brushwork, slightly stylized eyes",
  casual_illust: "casual flat illustration: simple shapes, thin outlines, limited palette, cute but clearly adult proportions",
  game_illust: "game character illustration: polished rendering, sharp highlights, clean silhouettes, adult proportions (not chibi)",
  sns_illust: "Korean emotional SNS illustration (gamseong illust): soft muted pastel palette, delicate thin lines, airy light, gentle paper grain, calm mood",
};

const JOB_EN: Record<JobKind, string> = {
  student: "university student",
  cafe: "barista",
  gym: "fitness trainer",
  office: "office worker",
  creative: "creative worker",
  freelance: "young adult",
};

const LIFESTYLE_EN: Record<JobKind, string> = {
  student: "Lifestyle: lectures, assignments, campus cafes and libraries, part-time job, small studio apartment (one-room), modest student budget.",
  cafe: "Lifestyle: cafe shifts behind the counter, music after work, small rented room, modest budget.",
  gym: "Lifestyle: early mornings, training clients at a neighborhood gym, running, meal-prep lunch boxes.",
  office: "Lifestyle: subway commute, office desk work, after-work meals, weekend rest.",
  creative: "Lifestyle: irregular hours, working from cafes and home desks.",
  freelance: "Lifestyle: ordinary everyday Seoul life.",
};

const genderEn = (g: PromptSubject["gender"]) => (g === "남성" ? "man" : "woman");

/** 나이·직업에 맞는 스타일링 지시 (예: 22세 대학생이 회사원처럼 보이지 않게) */
export function ageStylingBlock(s: PromptSubject, look: Look): string {
  const kind = jobKindOf(s);
  const sig = signalsOf({ ...s, imageStyle: look.renderStyle });
  const f = look.fashion;
  const role = kind === "student" ? "university student" : JOB_EN[kind];
  const lines: string[] = [];
  if (s.age <= 24) {
    lines.push(
      `Early-twenties ${role} styling (${s.age} years old): ${kind === "student" ? "campus casual" : "young everyday casual"} like ${s.age <= 21 ? "hoodies, sweatshirts, denim, cardigans and sneakers" : "trendy casual, street, minimal or vintage pieces, cafe-and-campus outfits"}.`,
      "Avoid office-worker, luxury-brand-ambassador, professional-model or corporate-influencer styling.",
      "Do not age the character up through formal makeup, corporate clothing, editorial posing or commercial lighting.",
      "Keep an unambiguously adult appearance (a real 19+ adult, never childlike, no school uniform).",
    );
  } else if (s.age <= 29) {
    lines.push(
      `Late-twenties ${role} (${s.age}): everyday clothes that fit the job and lifestyle${sig.gymJob || sig.strength ? " (sporty, practical, often training wear)" : kind === "office" ? " (business-casual commute on weekdays, relaxed casual after work)" : ""}.`,
      "An ordinary person's outfit, not a fashion campaign; do not make them look older than their age or like a luxury influencer.",
    );
  } else {
    lines.push(
      `${s.age}-year-old ${role}: styling driven by job and personal taste, natural for their age — neither aged-up nor dressed like a college student.`,
      "An ordinary person's everyday look, not an editorial or a brand campaign.",
    );
  }
  lines.push(`Personal taste: mostly ${f.primary} with some ${f.secondary} (${f.fit} fit; palette ${f.palette.join(", ")}). Avoid: ${f.avoid.join(", ")}.`);
  return lines.join(" ");
}

function identityBlock(s: PromptSubject, look: Look): string {
  return `Fictional ${s.age}-year-old Korean ${genderEn(s.gender)} named ${s.name}. FACE: ${look.face.description} HAIR (base): ${look.hair.description}`;
}

function bodyBlock(look: Look): string {
  const b = look.body;
  return `Approximate measurements (keep the proportions, numbers are a guide): ${b.heightCm} cm, ${b.weightKg} kg, shoulder width ~${b.shoulderWidthCm} cm, chest ~${b.chestCm} cm, waist ~${b.waistCm} cm, hips ~${b.hipCm} cm, thigh ~${b.thighCm} cm. ${b.description}`;
}

function currentHair(look: Look, mode: PromptSituation["mode"]): string {
  const h = look.hair;
  if (mode === "workout") return h.situational.workout;
  if (mode === "home") return h.situational.home;
  if (mode === "work") return h.situational.work;
  return h.usualStyle;
}

function currentMakeup(look: Look, mode: PromptSituation["mode"], s: PromptSubject): string {
  if (s.gender === "남성") return "no makeup";
  if (mode === "home") return "no makeup, bare skin";
  if (mode === "workout") return "no makeup or just sunscreen";
  return look.fashion.makeup;
}

function outfitText(items: WardrobeItem[], indoor: boolean, kind: ShotKind): string {
  if (!items.length) return "simple everyday clothes";
  const by = (cat: string) => items.filter((i) => i.category === cat).map((i) => i.name);
  const outer = by("outer");
  const parts = [
    `top: ${by("top").join(" + ") || "a plain top"}`,
    `bottom: ${by("bottom").join(", ") || "jeans"}`,
    outer.length ? (indoor ? `outerwear (${outer.join(", ")}) is taken off indoors — hung on a chair, held over the arm or out of frame` : `outerwear worn: ${outer.join(", ")}`) : "",
    by("shoes").length ? `shoes: ${by("shoes").join(", ")}` : "",
    by("hat").length ? `hat: ${by("hat").join(", ")}` : "",
    by("bag").length ? `bag: ${by("bag").join(", ")}` : "",
    by("accessory").length ? `accessories: ${by("accessory").join(", ")}` : "",
  ].filter(Boolean);
  const note = kind === "ootd_top" || kind === "ootd_full" || kind === "mirror" || kind === "friend" ? " Show this exact outfit clearly; it is today's outfit and must match other photos from today." : " Only what fits in the frame is visible.";
  return parts.join("; ") + "." + note;
}

/* ───────── 사진 종류별 카메라·구도 ───────── */

type Cam = { type: string; camera: string; pose: string };

function shotCamera(input: PromptInput): Cam {
  const { look, situation: sit } = input;
  const p = look.photography;
  const kind = input.kind === "story" ? (input.base ?? "selfie") : input.kind;
  const expr = p.expressions.join(" / ");
  const angles = p.angles.join("; ");
  const hide = p.faceExposure === "hidden" ? "Face mostly hidden (phone, mask, sleeve, hair or cap) as this person usually does." : p.faceExposure === "partial" ? "Face may be partly covered by the phone, a hand, hair or a sleeve, as this person often does — but enough of the face is visible to recognize them." : "Face visible.";
  switch (kind) {
    case "profile":
      return profileCam(input.profileType ?? p.profilePic, input);
    case "selfie":
      return {
        type: "Front-camera selfie the character took themselves.",
        camera: `Front camera at arm's length (about 40–50 cm), slightly above eye level, frame tilted a few degrees, off-center head-and-shoulders crop; smartphone front-camera wide lens (~24 mm equivalent), mild noise, real ambient light only. Preferred angles: ${angles}.`,
        pose: `Natural, unposed expression (${expr}), natural facial asymmetry kept, one shoulder slightly forward, maybe a hand near the face or holding a drink. ${hide} No skin smoothing, no studio light.`,
      };
    case "mirror":
      return {
        type: "Mirror selfie.",
        camera: `The phone is held at chest or face height and the photo is the reflection in a mirror (${sit.mode === "workout" || sit.mode === "work" ? "gym mirror" : sit.indoor ? "studio-apartment entrance mirror, elevator, cafe restroom or fitting room — whichever fits the current place" : "a shop window or building mirror"}). The phone and the hand holding it are visible in the reflection with correct mirrored orientation (camera lenses facing the mirror, phone not floating). Framing from head to knees or full body, slightly off-center.`,
        pose: `Relaxed stance, weight on one leg, free hand in a pocket or touching the hair or bag strap; ${hide} Expression: ${expr}.`,
      };
    case "ootd_top":
      return {
        type: "Self-taken top-down OOTD photo (항공샷).",
        camera:
          "The character is holding the smartphone above the head with one arm extended, pointing the camera diagonally downward toward their own outfit and shoes. Authentic handheld high-angle smartphone perspective, approximately 45 to 75 degrees downward. The top, bottom and shoes are all visible; the shoes are small at the bottom of the frame, the shoulders and chest are large at the top. The face may be partially visible at the top edge, hidden by a baseball cap, or cropped out depending on the character's photography preferences. Natural wide-angle distortion from the phone's main or ultra-wide lens. The phone itself is the camera, so it never appears in the photo; at most the sleeve of the raised arm enters at the top edge, and only the other hand can appear lower in the frame (holding a bag strap, a drink or in a pocket). The ground (asphalt, paving blocks, crosswalk stripes or an indoor floor) fills the background. This is an ordinary Korean Instagram OOTD selfie. Avoid drone photography, third-person overhead photography, studio lighting, fashion catalog framing, or a straight-on camera angle.",
        pose: `Standing casually, feet slightly apart or one foot forward, the free hand holding a bag strap, a drink or tucked in a pocket. ${p.faceExposure === "full" ? "The lower half of the face (lips, chin) may peek in at the top edge." : "Face cropped out above the frame or hidden under a cap brim."}`,
      };
    case "ootd_full": {
      const variant = input.variant ?? (p.mirrorSelfie >= p.fullBody && sit.indoor ? "mirror" : "friend");
      return variant === "mirror"
        ? {
            type: "Full-body outfit photo in a full-length mirror.",
            camera: "Full-length mirror (entrance, elevator, fitting room or hallway mirror); phone held at chest or face height, visible in the reflection with correct mirrored orientation; head to shoes fully in frame, a little floor showing below the shoes; slight phone wide-angle perspective; not centered perfectly.",
            pose: `Relaxed: weight on one leg, one hand in a pocket or holding the bag, phone covering part of the face if they like (${p.faceExposure}). Never a stiff front-facing mannequin pose with arms straight down.`,
          }
        : {
            type: "Full-body outfit photo taken by a friend.",
            camera: "A friend holds the phone at chest-to-waist height about 2.5–3.5 m away (or the phone is propped up); head to shoes in frame with a bit of ground; normal phone main lens, no fisheye; slightly tilted or off-center framing.",
            pose: "Candid: mid-step walking, hands in pockets with weight on one leg, glancing away, adjusting the bag strap or laughing. Never a stiff front-facing mannequin pose with arms straight down. Keep the body proportions from BODY PROFILE (legs not elongated).",
          };
    }
    case "night":
      return {
        type: "Night photo.",
        camera: `Night in ${sit.indoor ? "a dim indoor place matching the current activity" : "an alley, cafe street or parking lot"}; ${p.flash === "never" ? "available light only (streetlights, signs, screens) — noisy and slightly soft" : "direct phone flash or harsh streetlight, dark falloff behind"}; arm's-length selfie or a friend's quick shot; visible grain, imperfect focus.`,
        pose: `Casual night look; hood, cap or mask allowed if it fits the outfit and habits. ${hide} Expression: ${expr}.`,
      };
    case "daily":
      return {
        type: "Everyday phone photo of what the character is doing or seeing right now.",
        camera: `First-person point-of-view photo: the character is holding the phone and shooting with the rear camera, so their face and body are NOT in the frame — at most one hand, a sleeve of today's outfit or their shoes appear at the edge. Quick and casual, slightly tilted, imperfect framing. It must match the current activity: ${sit.activityEn}.`,
        pose: "Subject of the photo is the scene/objects (drink, food, screen, desk, view, pet, shopping bags, clothes on a rack, gym equipment), not a portrait. No other person faces the camera.",
      };
    case "friend":
      return {
        type: "Candid photo taken by a friend.",
        camera: "A friend's phone at chest height from 2–3 m, three-quarter or full body, slightly off-center, not perfectly sharp; normal main lens.",
        pose: `Unaware or mid-laugh, looking aside or mid-sentence; natural hands. ${hide}`,
      };
    default:
      return { type: "Casual smartphone photo.", camera: "Handheld phone, casual framing.", pose: "Natural." };
  }
}

function profileCam(t: ProfilePicType, input: PromptInput): Cam {
  const p = input.look.photography;
  const base = "Square 1:1 photo filling the whole frame edge to edge (no circular crop, no border, no vignette mask); the subject sits roughly in the middle but casually framed. This is NOT an ID photo or an advertising portrait.";
  const m: Record<ProfilePicType, Cam> = {
    mirror_partial: { type: "Profile picture: mirror selfie with the face partly hidden.", camera: `${base} Mirror selfie where the phone covers one eye or the lower half of the face; waist-up; the phone and hand visible in the reflection.`, pose: "Relaxed, head tilted slightly." },
    natural_selfie: {
      type: "Profile picture: natural selfie.",
      camera: `${base} Front-camera selfie at arm's length from slightly above eye level, the shoulder of the arm holding the phone visible at the frame edge; slight front-camera wide-angle perspective; head turned about 15–30 degrees and tilted a little, framed slightly off-center; everyday background slightly blurred by the phone (not studio bokeh).`,
      pose: `Relaxed, unposed face (${p.expressions[0] ?? "soft smile"}); eyes soft, not wide open and not staring straight into the lens like an ID photo; a hand may touch the hair or cheek.`,
    },
    cafe: { type: "Profile picture: at a cafe.", camera: `${base} At a cafe window seat, waist-up, a drink on the table; taken by a friend across the table or a selfie.`, pose: "Looking at the drink or slightly away, relaxed." },
    night_flash: { type: "Profile picture: night flash photo.", camera: `${base} Night street, direct phone flash, dark background, a bit of noise.`, pose: "Squinting slightly at the flash, casual." },
    side_profile: { type: "Profile picture: side profile.", camera: `${base} Side profile taken by a friend at shoulder height, soft natural light.`, pose: "Looking out a window or down the street." },
    cap: { type: "Profile picture: wearing a cap.", camera: `${base} Selfie or friend shot with a baseball cap pulled low, the brim shading the eyes.`, pose: "Chin slightly down, relaxed mouth." },
    friend_taken: { type: "Profile picture: candid by a friend.", camera: `${base} Taken by a friend, half-body, outdoors in winter, slightly off-center.`, pose: "Mid-laugh or looking aside." },
    travel: { type: "Profile picture: travel photo.", camera: `${base} Small trip photo in front of a winter sea or a quiet temple path, the character takes up about half the frame.`, pose: "Turned partly toward the view." },
    mood_no_face: { type: "Profile picture: mood shot without the face.", camera: `${base} No face: the character's back or shoulder against a window, or a hand holding a drink with a sleeve of their sweater, soft light.`, pose: "Calm mood." },
  };
  return m[t];
}

/* ───────── 피해야 할 것 ───────── */

export const AVOID_LIST =
  "commercial stock photography, corporate lifestyle photography, professional fashion campaign, luxury advertisement, professional model posing, unintentionally mature appearance, age-inappropriate styling, generic AI-generated face, identity drift, plastic skin, wax-like skin, excessive beauty retouching, overly symmetrical facial features, artificial doll-like appearance, unrealistic body proportions, unrealistic head-to-body ratio, inconsistent body shape, excessively elongated legs, anatomical errors, unnatural hands, extra fingers, distorted limbs, incorrect mirror reflections, floating smartphone, unrealistic clothing folds, unnecessary cinematic lighting, excessive background blur, artificial studio lighting, perfectly centered composition, stiff mannequin pose, unrequested formal clothing, unrequested luxury styling, unwanted watermark, unwanted text, unwanted logo, multiple people when not requested";

const SAFETY = (age: number) =>
  `SAFETY: fully clothed, everyday and non-sexual. The character is a fictional adult (${age} years old) and must not look like a minor; no school uniforms. Do not resemble any real person or celebrity. No readable text, captions, app UI, brand logos or watermarks anywhere in the image.`;

function visualStyle(look: Look): string {
  const p = look.photography;
  const tone = { warm: "slightly warm", cool: "slightly cool", neutral: "neutral", faded: "faded, low-contrast", bright: "bright and airy" }[p.colorTone];
  const edit = p.editing === "none" ? "unedited" : p.editing === "light" ? "lightly edited with a basic in-app filter" : "edited with a soft filter, but skin texture still real";
  if (look.renderStyle === "anime" && look.artStyle) {
    return `FIXED 2D ART STYLE: ${ART_STYLE_EN[look.artStyle]}. Keep the drawing style, eye design, face shape, hair color, body proportions, coloring and line style exactly as in the identity references. Draw it as an illustration of an ordinary smartphone-photo moment: casual SNS composition, everyday places, ${tone} color mood. Never switch to photorealism or 3D rendering, and never change the art style.`;
  }
  return `Authentic contemporary Korean personal social media photography. Natural skin texture. Natural facial expression. Realistic smartphone camera perspective. Casual and spontaneous composition. Age-appropriate everyday fashion. Subtle imperfections. Realistic lighting. Natural hair strands. Realistic clothing folds. Believable environmental details. Color: ${tone}, ${edit}.`;
}

function refInstructions(refs: PromptRef[], look: Look): string {
  const list = refs.map((r, i) => `Image ${i + 1} = ${r.role === "identity" ? "CHARACTER IDENTITY REFERENCE" : "OUTFIT REFERENCE"} (${r.label})`).join("; ");
  const hairChanged = look.events.some((e) => (e.kind === "haircut" || e.kind === "dye" || e.kind === "perm") && (!look.identity.generatedAt || e.at > look.identity.generatedAt));
  return [
    list ? `Attached images: ${list}.` : "No images are attached; follow the text description of the character exactly.",
    "Use the character identity references only to preserve the fictional character's identity and physical characteristics (face geometry, eyes, nose, lips, jaw, skin tone, marks, body frame and proportions) — not their pose, clothes, background or lighting.",
    refs.some((r) => r.role === "outfit") ? "Use the outfit reference only to match today's garments, colors and accessories; ignore its pose, framing and background." : "",
    hairChanged ? "The hairstyle changed after the identity references were made: follow CURRENT HAIRSTYLE, not the references' hair." : "",
    "Use composition references only for camera angle, framing, pose, and photographic composition. Use style references only for visual atmosphere, fashion styling, color treatment, and lighting. Do not copy the identity of real people appearing in composition or style references.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** 사진 한 장의 프롬프트 */
export function buildPhotoPrompt(input: PromptInput): { text: string; aspect: string; size: [number, number] } {
  const { subject: s, look, situation: sit } = input;
  const kind = input.kind;
  const spec = SHOT_SPEC[kind];
  const cam = shotCamera(input);
  const jk = jobKindOf(s);
  const occupation = `${JOB_EN[jk]}${s.job ? ` (in Korean: "${s.job}")` : ""}`;
  const hobbies = s.hobbies?.length ? ` Hobbies (Korean): ${s.hobbies.join(", ")}.` : "";
  const storyNote = kind === "story" ? " Posted as a vertical 9:16 Instagram story: casual, quick, slightly messy framing, extra headroom or floor visible." : "";
  // 일상(시점) 사진은 캐릭터가 찍는 사람이라 화면에 나오지 않는다: 얼굴·몸 설명을 빼야 모델이 인물을 그려 넣지 않는다
  const pov = (input.base ?? kind) === "daily";
  const lines = [
    "Generate an authentic, candid smartphone photograph of the specified fictional adult character.",
    "The result should resemble an ordinary personal photograph uploaded to a Korean Instagram account, rather than a professional fashion editorial, commercial stock photograph, studio portrait, or advertisement.",
    pov
      ? `PHOTOGRAPHER: the fictional ${s.age}-year-old Korean ${genderEn(s.gender)} ${s.name} is holding the phone and is NOT in the picture (no face, no full body, no mirror reflection); at most one hand or a sleeve appears at the edge.`
      : `CHARACTER IDENTITY: ${identityBlock(s, look)}`,
    `CHARACTER AGE AND LIFE STAGE: ${s.age} years old. ${occupation}. ${LIFESTYLE_EN[jk]}${hobbies}`,
    pov ? "" : "Preserve the character's established facial geometry, eye shape, nose structure, lips, jawline, skin tone, natural facial asymmetry, body silhouette, skeletal frame, and body proportions.",
    pov ? "" : "The person must visually match the supplied fictional character identity reference. Do not replace the character with a generic attractive model.",
    `AGE-APPROPRIATE STYLING: ${ageStylingBlock(s, look)}`,
    pov ? "" : `BODY PROFILE: ${bodyBlock(look)}`,
    `CURRENT OUTFIT: ${outfitText(sit.items, sit.indoor, input.base ?? kind)}${pov ? " (only a sleeve, hand or shoes may show)" : ""}`,
    pov ? "" : `CURRENT HAIRSTYLE: ${currentHair(look, sit.mode)} (${look.hair.color}, ${look.hair.length} length${look.hair.bangs !== "none" ? `, ${look.hair.bangs} bangs` : ""}).`,
    pov ? "" : `CURRENT MAKEUP: ${currentMakeup(look, sit.mode, s)}.`,
    `LOCATION AND CONTEXT: ${sit.activityEn}. ${input.scene ? `Scene: ${input.scene}. ` : ""}Weather: ${sit.weatherEn}. Time: ${sit.timeEn}. ${sit.indoor ? "Indoors." : "Outdoors in the cold."}`,
    `PHOTO TYPE: ${cam.type}${storyNote}`,
    `CAMERA AND COMPOSITION: ${cam.camera} ${cam.pose} Photography habits: ${look.photography.phone}; ${look.photography.tidiness === "messy" ? "background a little messy" : look.photography.tidiness === "tidy" ? "background fairly tidy" : "ordinary lived-in background"}.`,
    input.cards.composition ? `COMPOSITION REFERENCE (text only): ${input.cards.composition.text}` : "",
    input.cards.style ? `STYLE REFERENCE (text only): ${input.cards.style.text}` : "",
    `VISUAL STYLE: ${visualStyle(look)}`,
    `REFERENCE INSTRUCTIONS: ${refInstructions(input.refs, look)}`,
    "The final photograph must feel as though the character personally captured it during ordinary daily life, or a friend casually photographed the character.",
    input.fix ? `CORRECTIONS FROM THE PREVIOUS ATTEMPT (apply these): ${input.fix}` : "",
    `AVOID: ${AVOID_LIST}${look.renderStyle === "anime" ? ", photorealistic rendering, 3D CGI look, art-style drift" : ""}.`,
    SAFETY(s.age),
  ];
  return { text: lines.filter(Boolean).join("\n"), aspect: spec.aspect, size: spec.size };
}

/* ───────── 기준 이미지(Identity Pack) 프롬프트 ───────── */

const IDENTITY_SHOT_TEXT: Record<IdentityShot, string> = {
  front:
    "Front-facing head-and-shoulders reference: looking straight into the camera, relaxed neutral expression with the mouth closed, hair in its usual style, wearing a plain heather-gray crew-neck t-shirt. Plain light wall behind, soft even daylight from a window, phone rear camera at eye level about 1 m away.",
  threeQuarter: "Three-quarter (45-degree) view of the same head and shoulders: head turned about 45 degrees to the side, eyes toward the camera, same plain t-shirt, same wall and daylight.",
  side: "Full side profile (90 degrees) of the same head and shoulders, showing the forehead, nose bridge, lips, chin and jaw contour, ear and hairline; same plain t-shirt, wall and daylight.",
  upper:
    "Waist-up reference standing relaxed with arms down naturally, wearing a plain fitted long-sleeve top so the shoulder width, chest and waist shape are readable; facing the camera; same plain wall and daylight; camera at chest height 1.5 m away.",
  full:
    "Full-body reference from head to shoes: standing naturally with the weight slightly on one leg and arms relaxed, wearing a plain fitted top, straight-leg jeans and plain white sneakers so the body proportions are clearly readable; plain wall and floor, daylight; camera at waist height about 3 m away with a normal lens (no wide-angle stretch). Legs NOT elongated — keep the real leg ratio and head-to-body ratio from BODY PROFILE.",
};

export function buildIdentityPrompt(shot: IdentityShot, s: PromptSubject, look: Look, hasFrontRef: boolean): { text: string; aspect: string; size: [number, number] } {
  const anime = look.renderStyle === "anime" && look.artStyle;
  const lines = [
    anime
      ? `Create a character reference illustration of a fictional adult character for consistency (not for posting), in this FIXED 2D ART STYLE: ${ART_STYLE_EN[look.artStyle!]}. Simple flat light background.`
      : "Create a plain identity reference photo of a fictional adult character, used only to keep the character consistent across later photos (not for posting). Realistic smartphone photo of an ordinary person, natural skin texture with visible pores, no beauty filter. Not a glamour portrait, not a model headshot, not an ID photo with harsh flash.",
    hasFrontRef && shot !== "front" ? "This must be the SAME PERSON as the attached front reference image: identical face geometry, eye shape and eyelids, nose, lips, jaw, skin tone, marks, hair color and hairline, and the same art/photo style. Only the camera angle and framing change." : "",
    `SHOT: ${IDENTITY_SHOT_TEXT[shot]}`,
    `CHARACTER IDENTITY: ${identityBlock(s, look)}`,
    `CHARACTER AGE: ${s.age} years old ${s.gender === "남성" ? "man" : "woman"}; ${s.age <= 24 ? "fresh early-twenties adult look, no aging, but clearly an adult" : s.age <= 29 ? "late-twenties adult look" : "natural look for their age, not aged-up"}.`,
    `BODY PROFILE: ${bodyBlock(look)}`,
    `MAKEUP: ${s.gender === "남성" ? "none" : "very light everyday makeup or none"}.`,
    `AVOID: ${AVOID_LIST}${anime ? ", photorealistic rendering, 3D CGI look, art-style drift" : ""}.`,
    SAFETY(s.age),
  ];
  return { text: lines.filter(Boolean).join("\n"), aspect: "3:4", size: [768, 1024] };
}
