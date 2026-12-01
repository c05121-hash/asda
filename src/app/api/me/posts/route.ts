import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { saveAvatar } from "@/lib/avatar";
import { normalizeImage } from "@/lib/face";
import { getPlayerId, updatePlayer } from "@/lib/player";
import { runWave } from "@/lib/sim";

const MAX = 8 * 1024 * 1024;

// 내 피드 게시물 또는 스토리 올리기
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const kind = form?.get("kind") === "story" ? "story" : "post";
  const caption = String(form?.get("caption") ?? "").trim().slice(0, 300);
  if (!(file instanceof File)) return Response.json({ error: "사진을 골라 주세요." }, { status: 400 });
  if (file.size > MAX) return Response.json({ error: "8MB 이하 사진만 올릴 수 있어요." }, { status: 413 });
  const img = await normalizeImage(Buffer.from(await file.arrayBuffer()));
  if (!img) return Response.json({ error: "이미지 파일만 올릴 수 있어요." }, { status: 400 });
  const imageUrl = await saveAvatar(img);
  const id = randomUUID().slice(0, 10);
  const playerId = await getPlayerId();
  await updatePlayer(playerId, (s) => {
    if (kind === "post") s.posts.unshift({ id, imageUrl, caption, at: Date.now(), likes: 0, likedBy: [], comments: [] });
    else s.stories.unshift({ id, imageUrl, caption, at: Date.now(), views: 0, likedBy: [] });
  });
  after(() => runWave(playerId, kind, id).catch((e) => console.error("반응 시뮬레이션 실패", e)));
  return Response.json({ id, imageUrl }, { status: 201 });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return Response.json({ error: "id가 필요해요." }, { status: 400 });
  await updatePlayer(await getPlayerId(), (s) => {
    s.posts = s.posts.filter((p) => p.id !== id);
    s.stories = s.stories.filter((p) => p.id !== id);
  });
  return Response.json({ ok: true });
}
