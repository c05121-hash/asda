import { after } from "next/server";
import { saveAvatar } from "@/lib/avatar";
import { analyzeFace, normalizeImage } from "@/lib/face";
import { getPlayerId, updatePlayer } from "@/lib/player";
import { runWave } from "@/lib/sim";

const MAX = 8 * 1024 * 1024;

// 내 프로필 사진: 저장하고 얼굴상을 분석한다
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "사진을 골라 주세요." }, { status: 400 });
  if (form?.get("consent") !== "yes") return Response.json({ error: "본인 사진이라는 확인이 필요해요." }, { status: 400 });
  if (file.size > MAX) return Response.json({ error: "8MB 이하 사진만 올릴 수 있어요." }, { status: 413 });
  const img = await normalizeImage(Buffer.from(await file.arrayBuffer()), 720);
  if (!img) return Response.json({ error: "이미지 파일만 올릴 수 있어요." }, { status: 400 });

  let face = null;
  try {
    face = await analyzeFace(img);
  } catch (err) {
    console.error("얼굴 분석 실패", err);
    return Response.json({ error: "얼굴을 분석하지 못했어요. 잠시 후 다시 올려 주세요." }, { status: 502 });
  }
  if (!face) return Response.json({ error: "얼굴이 한 명만 또렷하게 나온 사진을 올려 주세요." }, { status: 422 });

  const url = await saveAvatar(img);
  const playerId = await getPlayerId();
  await updatePlayer(playerId, (s) => {
    s.avatarUrl = url;
    s.face = face;
  });
  // 새 프사에 대한 반응 (공개 계정이면 팔로우·선디엠이 올 수 있음)
  after(() => runWave(playerId, "avatar").catch((e) => console.error("반응 시뮬레이션 실패", e)));
  return Response.json({ avatarUrl: url, face });
}
