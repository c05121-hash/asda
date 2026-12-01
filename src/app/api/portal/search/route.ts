import { z } from "zod";
import { describeProfile, getPlayerId, loadPlayer } from "@/lib/player";
import { portalSearch } from "@/lib/portal";

const schema = z.object({ q: z.string().trim().min(1, "검색어를 입력하세요.").max(60) });

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "검색어를 확인하세요." }, { status: 400 });
  const id = await getPlayerId();
  const s = await loadPlayer(id);
  try {
    const results = await portalSearch(id, parsed.data.q, describeProfile(s.profile));
    return Response.json({ results });
  } catch (err) {
    console.error("검색 실패", err);
    return Response.json({ error: "검색 결과를 불러오지 못했어요. 다시 검색해 주세요." }, { status: 502 });
  }
}
