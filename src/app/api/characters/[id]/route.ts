import { startIdentityJob } from "@/lib/identity";
import { normalizeLook } from "@/lib/lookGen";
import { lookErrorKo, lookSchema } from "@/lib/lookSchema";
import { basicsOf, loadLook, saveLook } from "@/lib/lookStore";
import { clampBodyLimits, type Look } from "@/lib/lookTypes";
import { getPlayerId } from "@/lib/player";
import { deleteCharacter, updateCharacter } from "@/lib/store";
import { characterInputSchema } from "@/lib/validation";

export async function PATCH(req: Request, ctx: RouteContext<"/api/characters/[id]">) {
  const { id } = await ctx.params;
  const creatorId = await getPlayerId();
  if (!creatorId) return Response.json({ error: "수정 권한이 없습니다." }, { status: 403 });
  const raw = await req.json().catch(() => null);
  const parsed = characterInputSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." }, { status: 400 });
  }
  const lookParsed = raw?.look ? lookSchema.safeParse(raw.look?.body ? { ...raw.look, body: clampBodyLimits(raw.look.body) } : raw.look) : null;
  if (lookParsed && !lookParsed.success) return Response.json({ error: lookErrorKo(lookParsed.error) }, { status: 400 });
  const c = await updateCharacter(id, parsed.data, creatorId);
  if (!c) return Response.json({ error: "수정 권한이 없습니다." }, { status: 403 });
  const prev = await loadLook(c);
  const next = (lookParsed?.data as Look | undefined) ?? prev;
  if (next) {
    const { look } = normalizeLook(next, basicsOf(c));
    // 실사↔2D는 사용자가 직접 바꿨을 때만 바뀐다. 바뀌면 기준 이미지를 새 스타일로 다시 만든다.
    const styleChanged = Boolean(prev && prev.renderStyle !== look.renderStyle);
    await saveLook(c, styleChanged ? { ...look, identity: {} } : look);
    if (styleChanged) startIdentityJob(c, { regenerate: true });
  }
  return Response.json({ id: c.id });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/characters/[id]">) {
  const { id } = await ctx.params;
  const creatorId = await getPlayerId();
  if (!creatorId || !(await deleteCharacter(id, creatorId))) {
    return Response.json({ error: "삭제 권한이 없습니다." }, { status: 403 });
  }
  return new Response(null, { status: 204 });
}
