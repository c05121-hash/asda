import { randomUUID } from "node:crypto";
import { z } from "zod";
import { lookFromAppearance } from "@/lib/bodyControls";
import { generateHeroineSetup } from "@/lib/encounter";
import { todayKST } from "@/lib/events";
import { describeProfile, getPlayerId, loadPlayer } from "@/lib/player";

const schema = z.object({
  fromEvent: z.boolean().default(false),
  /** 사용자가 서술한 캐릭터 (이대로 설정·외모를 채운다) */
  concept: z.string().trim().max(2000).optional(),
  gender: z.enum(["남성", "여성"]).optional(),
});

// "AI 세팅" 버튼: 사용자의 서술(또는 오늘 이벤트 맥락)대로 캐릭터 설정과 외형(look) 초안을 채워 준다. 저장은 하지 않는다.
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "서술은 2000자까지 쓸 수 있어요." }, { status: 400 });
  const s = await loadPlayer(await getPlayerId());
  const day = parsed.data.fromEvent ? s.days[todayKST()] : undefined;
  try {
    const { appearance, ...setup } = await generateHeroineSetup(
      { hint: day?.encounter.heroineHint, scene: day?.encounter.scene, concept: parsed.data.concept, gender: parsed.data.gender, strict: true },
      describeProfile(s.profile),
    );
    const look = appearance ? lookFromAppearance({ ...setup, imageStyle: "realistic" }, appearance, randomUUID()) : null;
    return Response.json({ ...setup, look });
  } catch (err) {
    console.error("AI 세팅 실패", err);
    return Response.json({ error: "AI가 설정을 만들지 못했어요. 다시 눌러 주세요." }, { status: 502 });
  }
}
