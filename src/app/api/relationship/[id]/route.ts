import { getPlayerId, updatePlayer } from "@/lib/player";
import { notify } from "@/lib/sim";

// 내가 먼저 헤어지기
export async function DELETE(_req: Request, ctx: RouteContext<"/api/relationship/[id]">) {
  const { id } = await ctx.params;
  const ok = await updatePlayer(await getPlayerId(), (s) => {
    if (!s.partners.includes(id)) return false;
    s.partners = s.partners.filter((p) => p !== id);
    s.affinity[id] = Math.min(s.affinity[id] ?? 0, 30);
    delete s.flirts[id];
    (s.breakups ??= {})[id] = { at: Date.now(), by: "player", reason: "사용자가 먼저 헤어지자고 했다" };
    notify(s, { kind: "breakup", text: "연인과 헤어졌어요.", charId: id });
    return true;
  });
  return ok ? Response.json({ ok: true }) : Response.json({ error: "연인 사이가 아니에요." }, { status: 404 });
}
