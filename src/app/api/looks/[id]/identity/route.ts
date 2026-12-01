import { z } from "zod";
import { canEditLook } from "@/lib/devtools";
import { identityJob, startIdentityJob } from "@/lib/identity";
import { getLook } from "@/lib/lookStore";
import { IDENTITY_SHOTS } from "@/lib/lookTypes";
import { getPlayerId } from "@/lib/player";
import { findCharacter } from "@/lib/store";

// 기준 이미지(Identity Pack) 상태 조회
export async function GET(_req: Request, ctx: RouteContext<"/api/looks/[id]/identity">) {
  const { id } = await ctx.params;
  const playerId = await getPlayerId();
  const c = await findCharacter(id, playerId);
  if (!c) return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
  const look = await getLook(c);
  return Response.json({ identity: look.identity, job: identityJob(c.id) }, { headers: { "Cache-Control": "no-store" } });
}

const schema = z.object({
  /** true면 있는 것도 다시 만든다 */
  regenerate: z.boolean().default(false),
  /** 일부만 (정면을 다시 만들면 나머지도 따라서 다시 만든다) */
  shots: z.array(z.enum(IDENTITY_SHOTS)).min(1).max(5).optional(),
});

// 기준 이미지 생성·재생성 시작. 오래 걸리므로 백그라운드로 돌리고 GET으로 상태를 확인한다.
export async function POST(req: Request, ctx: RouteContext<"/api/looks/[id]/identity">) {
  const { id } = await ctx.params;
  const playerId = await getPlayerId();
  const c = await findCharacter(id, playerId);
  if (!c) return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
  if (!canEditLook(c, playerId)) return Response.json({ error: "수정 권한이 없습니다." }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const job = startIdentityJob(c, parsed.data);
  return Response.json({ job }, { status: 202 });
}
