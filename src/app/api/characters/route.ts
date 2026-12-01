import { startIdentityJob } from "@/lib/identity";
import { generateLook, normalizeLook } from "@/lib/lookGen";
import { lookSchema } from "@/lib/lookSchema";
import { basicsOf, loadDraftLook, saveLook } from "@/lib/lookStore";
import type { Look } from "@/lib/lookTypes";
import { getPlayerId } from "@/lib/player";
import { createCharacter } from "@/lib/store";
import { characterInputSchema } from "@/lib/validation";

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = characterInputSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." }, { status: 400 });
  }
  // 외형(look)은 선택: 보내지 않으면 프로필 이미지를 만들 때 쓴 초안, 그것도 없으면 자동 생성
  const lookParsed = raw?.look ? lookSchema.safeParse(raw.look) : null;
  if (lookParsed && !lookParsed.success) {
    return Response.json({ error: "외형 설정 값을 확인하세요." }, { status: 400 });
  }
  const creatorId = await getPlayerId();
  const c = await createCharacter(parsed.data, creatorId);
  const base = (lookParsed?.data as Look | undefined) ?? (await loadDraftLook(c.imageUrl));
  const look = base ? normalizeLook(base, basicsOf(c)).look : generateLook(basicsOf(c), { seed: c.id }).look;
  await saveLook(c, look);
  // 나머지 기준 이미지(45도·옆·상반신·전신)는 백그라운드로 만든다
  startIdentityJob(c);
  return Response.json({ id: c.id }, { status: 201 });
}
