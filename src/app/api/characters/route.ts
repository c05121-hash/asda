import { startIdentityJob } from "@/lib/identity";
import { generateLook, normalizeLook } from "@/lib/lookGen";
import { lookErrorKo, lookSchema } from "@/lib/lookSchema";
import { basicsOf, loadDraftLook, saveLook } from "@/lib/lookStore";
import { clampBodyLimits, type Look } from "@/lib/lookTypes";
import { getPlayerId } from "@/lib/player";
import { claimHeroine, linkHeroine, precheckHeroine } from "@/lib/heroine";
import { generateFeed } from "@/lib/social";
import { createCharacter, deleteCharacter, findCharacter, patchCharacter } from "@/lib/store";
import { characterInputSchema } from "@/lib/validation";

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = characterInputSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." }, { status: 400 });
  }
  // 외형(look)은 선택: 보내지 않으면 프로필 이미지를 만들 때 쓴 초안, 그것도 없으면 자동 생성
  const lookParsed = raw?.look ? lookSchema.safeParse(raw.look?.body ? { ...raw.look, body: clampBodyLimits(raw.look.body) } : raw.look) : null;
  if (lookParsed && !lookParsed.success) {
    return Response.json({ error: lookErrorKo(lookParsed.error) }, { status: 400 });
  }
  const creatorId = await getPlayerId();
  // 이벤트에서 만난 사람(히로인): 만들기 전에 그 이벤트에 붙일 수 있는지 먼저 보고, 만든 뒤 같은 요청에서 잇는다.
  // 잇기에 실패하면 만든 캐릭터를 지워서 이벤트와 떨어진 캐릭터가 남지 않게 한다
  const eventDate = typeof raw?.eventDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.eventDate) ? (raw.eventDate as string) : null;
  let release: (() => void) | null = null;
  if (eventDate) {
    const chk = await precheckHeroine(creatorId, eventDate);
    if (!chk.ok) return Response.json({ error: chk.error }, { status: chk.status });
    // 이미 만든 히로인이 있으면 새로 만들지 않고 그 사람을 돌려준다 (다시 눌러도 중복 생성 없음)
    if (chk.heroineId && (await findCharacter(chk.heroineId, creatorId))) return Response.json({ id: chk.heroineId, existing: true }, { status: 200 });
    release = claimHeroine(creatorId, eventDate);
    if (!release) return Response.json({ error: "이미 만드는 중이에요. 잠시만 기다려 주세요." }, { status: 409 });
  }
  try {
  const c = await createCharacter(parsed.data, creatorId);
  const base = (lookParsed?.data as Look | undefined) ?? (await loadDraftLook(c.imageUrl));
  const look = base ? normalizeLook(base, basicsOf(c)).look : generateLook(basicsOf(c), { seed: c.id }).look;
  await saveLook(c, look);
  if (eventDate) {
    const linked = await linkHeroine(creatorId, c, eventDate).catch((err) => ({ ok: false as const, error: String(err), status: 500 }));
    if (!linked.ok) {
      console.warn("[히로인 연결 실패 → 만든 캐릭터 되돌림]", creatorId, eventDate, linked.error);
      await deleteCharacter(c.id, creatorId);
      return Response.json({ error: linked.error }, { status: linked.status });
    }
    if (linked.stats) await patchCharacter(c.id, { stats: linked.stats });
    generateFeed(c, { posts: 3, highlights: 1 }).catch((err) => console.error("피드 생성 실패", err));
  }
  // 나머지 기준 이미지(45도·옆·상반신·전신)는 백그라운드로 만든다
  startIdentityJob(c);
  return Response.json({ id: c.id }, { status: 201 });
  } finally {
    release?.();
  }
}
