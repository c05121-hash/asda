import { randomUUID } from "node:crypto";
import { z } from "zod";
import { canEditLook } from "@/lib/devtools";
import { generateLook, normalizeLook } from "@/lib/lookGen";
import { bodySchema, lookBasicsSchema, lookSchema } from "@/lib/lookSchema";
import { basicsOf, getLook } from "@/lib/lookStore";
import { ART_STYLES, LOOK_PARTS, type Body, type Look, type LookBasics, type LookPart } from "@/lib/lookTypes";
import { getPlayerId } from "@/lib/player";
import { findCharacter } from "@/lib/store";

const schema = z.object({
  /** 캐릭터 기본 정보 (characterId가 있으면 저장된 캐릭터 정보를 쓴다) */
  basics: lookBasicsSchema.optional(),
  characterId: z.string().min(1).max(64).optional(),
  /** 다시 만들 부분. appearance는 신체·얼굴·머리, validate는 검사·보정만 */
  part: z.enum([...LOOK_PARTS, "appearance", "all", "validate"]),
  /** 지금 편집 중인 외형 (있으면 그 위에서 일부만 바꾼다) */
  look: lookSchema.optional(),
  /** 사용자가 직접 정한 값 (예: 키) */
  overrides: bodySchema.partial().optional(),
  artStyle: z.enum(ART_STYLES).optional(),
});

// 외형 자동 생성·부분 재생성·검사. 저장하지 않고 결과만 돌려준다 (저장은 캐릭터 저장이나 PATCH /api/looks/[id]).
// 잠근 부분(locks)은 바뀌지 않는다.
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const d = parsed.data;
  let basics: LookBasics | null = d.basics ? (d.basics as LookBasics) : null;
  let base: Look | null = (d.look as Look | undefined) ?? null;
  if (d.characterId) {
    const playerId = await getPlayerId();
    const c = await findCharacter(d.characterId, playerId);
    if (!c) return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
    if (!canEditLook(c, playerId)) return Response.json({ error: "수정 권한이 없습니다." }, { status: 403 });
    basics = basicsOf(c);
    base ??= await getLook(c);
  }
  if (!basics) return Response.json({ error: "캐릭터 기본 정보(나이·성별 등)가 필요해요." }, { status: 400 });
  // 편집 화면에서 외모 수준을 직접 바꿨으면 그 값으로 다시 만든다
  if (base?.face?.appeal != null) basics = { ...basics, looks: base.face.appeal };

  if (d.part === "validate") {
    if (!base) return Response.json({ error: "검사할 외형이 없어요." }, { status: 400 });
    return Response.json(normalizeLook(base, basics));
  }
  const parts: LookPart[] | "all" = d.part === "all" ? "all" : d.part === "appearance" ? ["body", "face", "hair"] : [d.part];
  // 버튼을 누를 때마다 다른 결과가 나오도록 새 시드 (저장된 뒤에는 그 값이 고정된다)
  const { look, fixes } = generateLook(basics, { seed: randomUUID(), base, parts, overrides: d.overrides as Partial<Body> | undefined, artStyle: d.artStyle });
  // 새 시드로 만든 부분 외에는 원래 시드를 유지한다
  const out = base ? { ...look, seed: base.seed } : look;
  return Response.json({ look: out, fixes });
}
