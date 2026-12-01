import { connection } from "next/server";
import { isDevTools } from "@/lib/devtools";
import { queueStatus } from "@/lib/imageQueue";
import { listMeta } from "@/lib/photoMeta";

// 개발자 전용: 최근 생성 이미지의 메타데이터 (프롬프트, 참고 이미지, 모델, 시간, 품질 검사).
// API 키 같은 비밀 값은 메타데이터에 들어가지 않는다.
export async function GET(req: Request) {
  await connection();
  if (!isDevTools()) return new Response(null, { status: 404 });
  const q = new URL(req.url).searchParams;
  const characterId = q.get("characterId") ?? undefined;
  const limit = Math.max(1, Math.min(100, Number(q.get("limit")) || 20));
  const photos = await listMeta({ characterId, limit });
  return Response.json({ photos, queue: queueStatus() }, { headers: { "Cache-Control": "no-store" } });
}

// 개발자 전용 시험 촬영: 관계(맞팔·호감도) 조건 없이 한 캐릭터의 장면 사진을 찍어 본다 (화질·동일 인물 검증용)
//   POST {"characterId", "kind": "selfie"|"mirror"|"ootd_full"|..., "scene", "purpose"?: "dm"|"feed"|"story", "affinity"?}
export async function POST(req: Request) {
  if (!isDevTools()) return new Response(null, { status: 404 });
  const { z } = await import("zod");
  const { SHOT_KINDS } = await import("@/lib/lookTypes");
  const { takePhoto } = await import("@/lib/photoPipeline");
  const { listAllCharacters } = await import("@/lib/store");
  const parsed = z
    .object({
      characterId: z.string().min(1).max(64),
      kind: z.enum(SHOT_KINDS),
      scene: z.string().trim().min(1).max(400),
      purpose: z.enum(["dm", "feed", "story"]).default("feed"),
      affinity: z.number().min(0).max(100).default(50),
      card: z.string().max(60).optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const d = parsed.data;
  const c = (await listAllCharacters()).find((x) => x.id === d.characterId);
  if (!c) return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
  const { url, meta } = await takePhoto(c, { kind: d.kind, scene: d.scene, purpose: d.purpose, affinity: d.affinity, card: d.card });
  return Response.json({ url, qa: meta.qa?.overall, makeup: meta.makeup, exposure: (meta as { exposure?: unknown }).exposure ?? null }, { status: 201 });
}
