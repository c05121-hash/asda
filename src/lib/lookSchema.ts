// 외형 입력 검증 (API에서 사용). 숫자 범위만 1차로 막고, 서로 모순되는 값은 normalizeLook이 고친다.
import { z } from "zod";
import { FACE_TYPES } from "./compat";
import {
  ART_STYLES,
  BANGS,
  BODY_DIMS,
  BODY_LEVELS,
  BODY_TYPES,
  CUPS,
  BROW_SHAPES,
  EXPRESSIONS,
  EXPOSURE_LEVELS,
  EYE_SHAPES,
  EYE_SPACINGS,
  EYE_TILTS,
  EYELIDS,
  FACE_SHAPES,
  FASHION_STYLES,
  FAT_DISTRIBUTIONS,
  FRAME_TYPES,
  FREQS,
  HAIR_COLORS,
  HAIR_LENGTHS,
  HAIR_TEXTURES,
  HAND_SIZES,
  JAWLINES,
  LENGTH3,
  LEVEL3,
  LOOK_PARTS,
  NECK_LENGTHS,
  NOSE_TIPS,
  OCCASIONS,
  PARTINGS,
  PRICE_TIERS,
  PROFILE_PIC_TYPES,
  SEASONS,
  SILHOUETTES,
  SIZE3,
  SKIN_TEXTURES,
  SKIN_TONES,
  THICKNESS3,
  WARDROBE_CATEGORIES,
} from "./lookTypes";

const num = (lo: number, hi: number) => z.coerce.number().min(lo).max(hi);
const str = (max: number) => z.string().trim().max(max);
const url = z
  .string()
  .regex(/^(\/api\/avatars\/[a-f0-9-]{36}\.webp|\/characters\/[a-z0-9-]+\/identity\/[a-zA-Z]+\.webp)$/)
  .optional();

export const bodySchema = z.object({
  heightCm: num(140, 210),
  weightKg: num(35, 160),
  bodyType: z.enum(BODY_TYPES),
  frameType: z.enum(FRAME_TYPES),
  shoulderWidthCm: num(28, 60),
  chestCm: num(60, 140),
  waistCm: num(50, 130),
  hipCm: num(70, 140),
  armLengthCm: num(55, 95),
  legRatio: num(0.4, 0.55),
  upperLowerRatio: num(0.8, 1.5).optional().default(1.13),
  headToBody: num(6, 8.5),
  neckLength: z.enum(NECK_LENGTHS),
  muscleLevel: num(0, 100),
  fatDistribution: z.enum(FAT_DISTRIBUTIONS),
  thighCm: num(35, 85),
  calfCm: num(25, 55),
  handSize: z.enum(HAND_SIZES),
  silhouette: z.enum(SILHOUETTES).optional().default("I"),
  figure: num(0, 100).optional(),
  levels: z.partialRecord(z.enum(BODY_DIMS), z.enum(BODY_LEVELS)).optional(),
  underbustCm: num(60, 110).optional(),
  cup: z.enum(CUPS).optional(),
  description: str(1500).optional().default(""),
});

export const faceSchema = z.object({
  shape: z.enum(FACE_SHAPES),
  ratio: num(1.1, 1.7),
  foreheadWidth: z.enum(SIZE3),
  foreheadHeight: z.enum(LEVEL3),
  eyeSize: z.enum(SIZE3),
  eyeSpacing: z.enum(EYE_SPACINGS),
  eyeTilt: z.enum(EYE_TILTS),
  eyeShape: z.enum(EYE_SHAPES),
  eyelid: z.enum(EYELIDS),
  browShape: z.enum(BROW_SHAPES),
  browThickness: z.enum(THICKNESS3),
  noseLength: z.enum(LENGTH3),
  noseHeight: z.enum(LEVEL3),
  noseTip: z.enum(NOSE_TIPS),
  lipThickness: z.enum(THICKNESS3),
  lipWidth: z.enum(SIZE3),
  philtrum: z.enum(LENGTH3),
  jawline: z.enum(JAWLINES),
  chinLength: z.enum(LENGTH3),
  cheekbones: z.enum(LEVEL3),
  cheekVolume: z.enum(LEVEL3),
  skinTone: z.enum(SKIN_TONES),
  skinTexture: z.enum(SKIN_TEXTURES),
  marks: z.array(str(80)).max(4),
  asymmetry: str(120),
  defaultExpression: z.enum(EXPRESSIONS),
  impression: str(40),
  faceType: z.enum(FACE_TYPES),
  appeal: num(0, 100).optional(),
  description: str(2000).optional().default(""),
});

export const hairSchema = z.object({
  length: z.enum(HAIR_LENGTHS),
  color: z.enum(HAIR_COLORS),
  dyed: z.boolean(),
  bangs: z.enum(BANGS),
  parting: z.enum(PARTINGS),
  thickness: z.enum(THICKNESS3),
  volume: z.enum(LEVEL3),
  texture: z.enum(HAIR_TEXTURES),
  usualStyle: str(200),
  situational: z.object({ workout: str(200), home: str(200), date: str(200), work: str(200) }),
  description: str(1000).optional().default(""),
});

export const fashionSchema = z.object({
  primary: z.enum(FASHION_STYLES),
  secondary: z.enum(FASHION_STYLES),
  interest: num(0, 100),
  budget: z.enum(PRICE_TIERS),
  fit: z.enum(["oversized", "regular", "slim", "mixed"]),
  palette: z.array(str(30)).max(8),
  avoid: z.array(str(120)).max(10),
  notes: str(200),
  makeup: str(300),
  exposure: z.enum(EXPOSURE_LEVELS).optional(),
});

export const wardrobeItemSchema = z.object({
  id: str(40).min(1),
  category: z.enum(WARDROBE_CATEGORIES),
  name: str(160).min(1),
  nameKo: str(80).min(1),
  color: str(30),
  material: str(60),
  seasons: z.array(z.enum(SEASONS)).max(4),
  occasions: z.array(z.enum(OCCASIONS)).max(8),
  priceTier: z.enum(PRICE_TIERS),
  preference: num(1, 5),
  warmth: num(0, 3),
  lastWorn: str(10).optional(),
});

const freq = z.enum(FREQS);
export const photographySchema = z.object({
  phone: str(200),
  frontCamera: num(0, 100),
  mirrorSelfie: num(0, 100),
  topDown: num(0, 100),
  fullBody: num(0, 100),
  faceExposure: z.enum(["full", "partial", "hidden"]),
  editing: z.enum(["none", "light", "moderate"]),
  flash: z.enum(["never", "night", "often"]),
  angles: z.array(str(120)).max(5),
  colorTone: z.enum(["warm", "cool", "neutral", "faded", "bright"]),
  postFreq: z.object({ photo: freq, story: freq, feed: freq }),
  expressions: z.array(str(80)).max(6),
  tidiness: z.enum(["tidy", "normal", "messy"]),
  textOverlay: z.enum(["none", "sometimes", "often"]),
  profilePic: z.enum(PROFILE_PIC_TYPES),
  subjects: z.array(str(60)).max(8),
  notes: str(300),
});

export const lookSchema = z.object({
  version: z.literal(1).default(1),
  seed: str(80).min(1),
  renderStyle: z.enum(["realistic", "anime"]),
  artStyle: z.enum(ART_STYLES).optional(),
  body: bodySchema,
  face: faceSchema,
  hair: hairSchema,
  fashion: fashionSchema,
  wardrobe: z.array(wardrobeItemSchema).max(60),
  photography: photographySchema,
  locks: z.partialRecord(z.enum(LOOK_PARTS), z.boolean()).default({}),
  identity: z
    .object({
      front: url,
      threeQuarter: url,
      side: url,
      upper: url,
      full: url,
      generatedAt: str(40).optional(),
      model: str(80).optional(),
    })
    .default({}),
  events: z
    .array(z.object({ at: str(40), kind: z.enum(["haircut", "dye", "perm", "weight", "training", "other"]), note: str(200) }))
    .max(30)
    .default([]),
  updatedAt: str(40).optional().default(""),
});

export const lookBasicsSchema = z.object({
  name: str(30).default(""),
  age: z.coerce.number().int().min(19, "등장인물은 만 19세 이상이어야 해요.").max(99).default(22),
  gender: z.enum(["남성", "여성"]).default("여성"),
  job: str(40).optional(),
  hobbies: z.array(str(20)).max(5).optional(),
  description: str(1000).optional(),
  personality: str(1000).optional(),
  imageStyle: z.enum(["anime", "realistic"]).default("realistic"),
  looks: num(0, 100).optional(),
  wealth: num(0, 100).optional(),
});
