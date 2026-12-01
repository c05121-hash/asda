import { z } from "zod";
import { todayKST } from "@/lib/events";
import { takePhoto } from "@/lib/photoPipeline";
import { getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { findCharacter } from "@/lib/store";

// 사진 만들기 (웹): 내가 만든 캐릭터나 맞팔인 캐릭터의 사진을 장면을 정해 직접 찍어 본다.
// 비용 때문에 사람마다 하루 STUDIO_DAILY_LIMIT장(기본 20)까지, 한 번에 한 장씩.

const KINDS = ["selfie", "mirror", "ootd_full", "friend", "daily", "night", "story"] as const;
const schema = z.object({
  characterId: z.string().min(1).max(64),
  kind: z.enum(KINDS),
  scene: z.string().trim().min(2, "장면을 적어 주세요.").max(300),
});
const limit = () => Math.max(1, Number(process.env.STUDIO_DAILY_LIMIT) || 20);
const busy = new Set<string>();

export async function GET() {
  const s = await loadPlayer(await getPlayerId());
  const used = s.studio?.date === todayKST() ? s.studio.count : 0;
  return Response.json({ remaining: Math.max(0, limit() - used), limit: limit() });
}

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const { characterId, kind, scene } = parsed.data;
  const playerId = await getPlayerId();
  const c = await findCharacter(characterId, playerId);
  if (!c) return Response.json({ error: "캐릭터를 찾을 수 없어요." }, { status: 404 });
  const s = await loadPlayer(playerId);
  const allowed = c.creatorId === playerId || s.follows[c.id]?.status === "mutual" || s.partners.includes(c.id);
  if (!allowed) return Response.json({ error: "내가 만든 캐릭터나 맞팔인 사람의 사진만 만들 수 있어요." }, { status: 403 });
  if (busy.has(playerId)) return Response.json({ error: "지금 만들고 있는 사진이 있어요. 끝나면 다시 눌러 주세요." }, { status: 429 });

  // 하루 한도: 먼저 한 장을 잡아 두고, 실패하면 돌려준다
  const today = todayKST();
  const ok = await updatePlayer(playerId, (st) => {
    const used = st.studio?.date === today ? st.studio.count : 0;
    if (used >= limit()) return false;
    st.studio = { date: today, count: used + 1 };
    return true;
  });
  if (!ok) return Response.json({ error: `오늘은 ${limit()}장까지 만들 수 있어요. 내일 다시 해 주세요.` }, { status: 429 });

  busy.add(playerId);
  try {
    const { url, meta } = await takePhoto(c, { kind, scene, purpose: kind === "story" ? "story" : "feed", affinity: s.affinity[c.id] ?? 50 });
    const after = await loadPlayer(playerId);
    return Response.json({ url, qa: meta.qa?.overall ?? null, remaining: Math.max(0, limit() - (after.studio?.count ?? 0)) }, { status: 201 });
  } catch (err) {
    console.error("사진 만들기 실패", err instanceof Error ? err.message : err);
    await updatePlayer(playerId, (st) => {
      if (st.studio?.date === today && st.studio.count > 0) st.studio.count--;
    });
    const status = (err as { status?: number }).status === 429 ? 429 : 502;
    return Response.json({ error: status === 429 ? "지금 사진 요청이 많아요. 잠시 후 다시 해 주세요." : "사진을 만들지 못했어요. 장면을 조금 바꿔서 다시 해 보세요." }, { status });
  } finally {
    busy.delete(playerId);
  }
}
