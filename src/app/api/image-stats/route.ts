import { connection } from "next/server";
import { queueStatus } from "@/lib/imageQueue";

// 이미지 대기열 측정값: 대기열 대기·앱 자체 RPM 대기·API 응답·429 횟수·백오프·시도 횟수·한 장 전체 시간.
// 서버 PC에서만(localhost) 본다.
export async function GET(req: Request) {
  await connection();
  const host = new URL(req.url).hostname;
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") return new Response(null, { status: 404 });
  return Response.json(queueStatus(), { headers: { "Cache-Control": "no-store" } });
}
