import { getCreatorId } from "@/lib/creator";
import { deleteCharacter, updateCharacter } from "@/lib/store";
import { characterInputSchema } from "@/lib/validation";

export async function PATCH(req: Request, ctx: RouteContext<"/api/characters/[id]">) {
  const { id } = await ctx.params;
  const creatorId = await getCreatorId();
  if (!creatorId) return Response.json({ error: "수정 권한이 없습니다." }, { status: 403 });
  const parsed = characterInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." }, { status: 400 });
  }
  const c = await updateCharacter(id, parsed.data, creatorId);
  if (!c) return Response.json({ error: "수정 권한이 없습니다." }, { status: 403 });
  return Response.json({ id: c.id });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/characters/[id]">) {
  const { id } = await ctx.params;
  const creatorId = await getCreatorId();
  if (!creatorId || !(await deleteCharacter(id, creatorId))) {
    return Response.json({ error: "삭제 권한이 없습니다." }, { status: 403 });
  }
  return new Response(null, { status: 204 });
}
