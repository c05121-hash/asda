import { z } from "zod";
import { canEditLook, isDevTools } from "@/lib/devtools";
import { identityJob } from "@/lib/identity";
import { applyAppearanceChange, normalizeLook, type AppearanceChange } from "@/lib/lookGen";
import { lookSchema } from "@/lib/lookSchema";
import { basicsOf, getLook, updateLook } from "@/lib/lookStore";
import { ART_STYLES, HAIR_COLORS, HAIR_LENGTHS, HAIR_TEXTURES, BANGS, LOOK_PARTS, type Look } from "@/lib/lookTypes";
import { getPlayerId } from "@/lib/player";
import { findCharacter } from "@/lib/store";

// 캐릭터 외형 읽기 (캐릭터를 볼 수 있는 사람) / 고치기 (만든 사람, 기본 캐릭터는 개발자 도구에서만)
export async function GET(_req: Request, ctx: RouteContext<"/api/looks/[id]">) {
  const { id } = await ctx.params;
  const playerId = await getPlayerId();
  const c = await findCharacter(id, playerId);
  if (!c) return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
  const look = await getLook(c);
  return Response.json(
    { look, canEdit: canEditLook(c, playerId), job: identityJob(c.id), devTools: isDevTools() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

const changeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("haircut"), length: z.enum(HAIR_LENGTHS), bangs: z.enum(BANGS).optional(), note: z.string().max(200).optional() }),
  z.object({ kind: z.literal("dye"), color: z.enum(HAIR_COLORS), note: z.string().max(200).optional() }),
  z.object({ kind: z.literal("perm"), texture: z.enum(HAIR_TEXTURES), note: z.string().max(200).optional() }),
  z.object({ kind: z.literal("weight"), deltaKg: z.number().min(-15).max(15), note: z.string().max(200).optional() }),
  z.object({ kind: z.literal("training"), muscleDelta: z.number().min(-30).max(30), note: z.string().max(200).optional() }),
]);

const patchSchema = z.object({
  /** 고친 외형 전체 (서버가 검사·보정하고 묘사를 다시 계산한다) */
  look: lookSchema.optional(),
  /** 잠금만 바꿀 때 */
  locks: z.partialRecord(z.enum(LOOK_PARTS), z.boolean()).optional(),
  /** 2D 화풍 (바꾸면 기준 이미지를 다시 만들어야 한다) */
  artStyle: z.enum(ART_STYLES).optional(),
  /** 머리 자르기·염색·체중 변화 같은 외형 이벤트 */
  change: changeSchema.optional(),
});

export async function PATCH(req: Request, ctx: RouteContext<"/api/looks/[id]">) {
  const { id } = await ctx.params;
  const playerId = await getPlayerId();
  const c = await findCharacter(id, playerId);
  if (!c) return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
  if (!canEditLook(c, playerId)) return Response.json({ error: "수정 권한이 없습니다." }, { status: 403 });
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "외형 설정 값을 확인하세요." }, { status: 400 });
  const d = parsed.data;
  const basics = basicsOf(c);
  let fixes: string[] = [];
  let identityStale = false;
  const look = await updateLook(c, (cur) => {
    let next: Look = cur;
    if (d.look) {
      // 기준 이미지 URL은 서버에 저장된 값만 쓴다
      const r = normalizeLook({ ...(d.look as Look), identity: cur.identity, events: cur.events }, basics);
      next = r.look;
      fixes = r.fixes;
      identityStale ||= JSON.stringify(cur.face) !== JSON.stringify(next.face) || cur.body.bodyType !== next.body.bodyType || Math.abs(cur.body.heightCm - next.body.heightCm) >= 3;
    }
    if (d.locks) next = { ...next, locks: { ...next.locks, ...d.locks } };
    if (d.artStyle && next.renderStyle === "anime" && d.artStyle !== next.artStyle) {
      next = { ...next, artStyle: d.artStyle };
      identityStale = true;
    }
    if (d.change) next = applyAppearanceChange(next, d.change as AppearanceChange, basics);
    return next;
  });
  return Response.json({ look, fixes, identityStale });
}
