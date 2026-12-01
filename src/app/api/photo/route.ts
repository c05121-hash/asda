import { z } from "zod";
import { todayKST } from "@/lib/events";
import { DM_PHOTO_KINDS } from "@/lib/lookTypes";
import { takePhoto } from "@/lib/photoPipeline";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { addStory } from "@/lib/social";
import { findCharacter } from "@/lib/store";

const schema = z.object({
  characterId: z.string().min(1).max(64),
  kind: z.enum(DM_PHOTO_KINDS),
  scene: z.string().trim().min(1).max(400),
  story: z.boolean().default(false),
  caption: z.string().max(200).optional(),
});

// DM 중 캐릭터가 보내는 사진을 만든다. 보낼지·어떤 종류로 찍을지는 /api/chat에서 캐릭터가 정했고,
// 여기서는 호감도 조건을 다시 확인한 뒤 새 파이프라인(기준 이미지·오늘 옷·품질 검사)으로 만든다.
// 같은 옷·같은 종류로 방금 찍은 사진이 있으면 그 사진을 다시 보낸다.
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
    const { url, reused, meta } = await takePhoto(c, { kind, scene, purpose: "dm", allowReuse: true, affinity });
    // 스토리에 올릴 만한 순간이면 캐릭터 스토리에도 올린다 (쌩얼 사진은 이 사람에게만 보낸 것이라 올리지 않는다)
    if (story && !reused && meta.makeup !== "bare") {
      await addStory({
        characterId: c.id,
        date: todayKST(),
        condition: "chat",
        situation: scene,
        caption: (caption ?? "").slice(0, 40),
        image: url,
      });
    }
    return Response.json({ url, reused, makeup: meta.makeup, captionHint: meta.captionHint }, { status: 201 });
  } catch (err) {
    console.error("사진 생성 실패", err instanceof Error ? err.message : err);
    const status = (err as { status?: number }).status === 429 ? 429 : 502;
    return Response.json({ error: status === 429 ? "지금 사진 요청이 많아요. 잠시 후 다시 부탁해 보세요." : "사진을 불러오지 못했어요." }, { status });
  }
}
