import { z } from "zod";
import { generatePhoto, saveAvatar } from "@/lib/avatar";
import { todayKST } from "@/lib/events";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { addStory } from "@/lib/social";
import { findCharacter } from "@/lib/store";

const schema = z.object({
  characterId: z.string().min(1).max(64),
  kind: z.enum(["selfie", "ootd_top", "ootd_full", "daily"]),
  scene: z.string().trim().min(1).max(400),
  story: z.boolean().default(false),
  caption: z.string().max(200).optional(),
});

// DM 중 캐릭터가 보내는 사진을 만든다. 보낼지 말지는 /api/chat에서 호감도로 이미 정했고, 여기서도 다시 확인한다.
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const { characterId, kind, scene, story, caption } = parsed.data;
  const playerId = await getPlayerId();
  const c = await findCharacter(characterId, playerId);
  if (!c) return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
  const player = await loadPlayer(playerId);
  const affinity = player.affinity[c.id] ?? 0;
  if (player.follows[c.id]?.status !== "mutual" || affinity < 20 || (affinity < 50 && kind === "ootd_full")) {
    return Response.json({ error: "아직 이 사진을 받을 만한 사이가 아니에요." }, { status: 403 });
  }
  try {
    const url = await saveAvatar(await generatePhoto(c, kind, scene));
    // 스토리에 올릴 만한 순간이면 캐릭터 스토리에도 올린다
    if (story) {
      await addStory({
        characterId: c.id,
        date: todayKST(),
        condition: "chat",
        situation: scene,
        caption: (caption ?? "").slice(0, 40),
        image: url,
      });
    }
    return Response.json({ url }, { status: 201 });
  } catch (err) {
    console.error("사진 생성 실패", err);
    return Response.json({ error: "사진을 불러오지 못했어요." }, { status: 502 });
  }
}
