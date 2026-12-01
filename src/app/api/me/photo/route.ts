import { after } from "next/server";
import { saveAvatar } from "@/lib/avatar";
import { analyzeFace, normalizeImage } from "@/lib/face";
import { getPlayerId, updatePlayer } from "@/lib/player";
import { runWave } from "@/lib/sim";

const MAX = 8 * 1024 * 1024;

const REJECT = {
  not_photo: "실제 사람 얼굴 사진만 평가해요. 그림·캐릭터·기본 이미지는 평가하지 않아요.",
  no_single_face: "얼굴이 한 명만 또렷하게 나온 사진을 올려 주세요.",
} as const;

// mode=face: 얼굴 평가(실제 사람 얼굴일 때만). useAsAvatar=yes면 프로필 사진으로도 쓴다.
// mode=avatar: 프로필 사진만 바꾸고 평가는 하지 않는다.
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const mode = form?.get("mode") === "avatar" ? "avatar" : "face";
  if (!(file instanceof File)) return Response.json({ error: "사진을 골라 주세요." }, { status: 400 });
  if (file.size > MAX) return Response.json({ error: "8MB 이하 사진만 올릴 수 있어요." }, { status: 413 });
  const img = await normalizeImage(Buffer.from(await file.arrayBuffer()), 720);
  if (!img) return Response.json({ error: "이미지 파일만 올릴 수 있어요." }, { status: 400 });
  const playerId = await getPlayerId();

  if (mode === "avatar") {
    const url = await saveAvatar(img);
    await updatePlayer(playerId, (s) => {
      s.avatarUrl = url;
    });
    after(() => runWave(playerId, "avatar").catch((e) => console.error("반응 시뮬레이션 실패", e)));
    return Response.json({ avatarUrl: url, face: null, evaluated: false });
  }

  if (form?.get("consent") !== "yes") return Response.json({ error: "본인 얼굴 사진이라는 확인이 필요해요." }, { status: 400 });
  let result;
  try {
    result = await analyzeFace(img);
  } catch (err) {
    console.error("얼굴 분석 실패", err);
    return Response.json({ error: "얼굴을 분석하지 못했어요. 잠시 후 다시 올려 주세요." }, { status: 502 });
  }
  if (typeof result === "string") return Response.json({ error: REJECT[result], reason: result }, { status: 422 });
  const face = result;

  const useAsAvatar = form?.get("useAsAvatar") === "yes";
  const url = useAsAvatar ? await saveAvatar(img) : null;
  await updatePlayer(playerId, (s) => {
    s.face = face;
    if (url) s.avatarUrl = url;
  });
  // 새 프사에 대한 반응 (공개 계정이면 팔로우·선디엠이 올 수 있음)
  if (url) after(() => runWave(playerId, "avatar").catch((e) => console.error("반응 시뮬레이션 실패", e)));
  return Response.json({ avatarUrl: url, face, evaluated: true });
}
