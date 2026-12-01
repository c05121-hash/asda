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
