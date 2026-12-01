import { z } from "zod";
import { generateHeroineSetup } from "@/lib/encounter";
import { todayKST } from "@/lib/events";
import { describeProfile, getPlayerId, loadPlayer } from "@/lib/player";

const schema = z.object({
  fromEvent: z.boolean().default(false),
  concept: z.string().trim().max(300).optional(),
  gender: z.enum(["남성", "여성"]).optional(),
});

// "AI 세팅" 버튼: 오늘 이벤트 맥락(또는 짧은 콘셉트)으로 캐릭터 설정 초안을 채워 준다. 저장은 하지 않는다.
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const s = await loadPlayer(await getPlayerId());
  const day = parsed.data.fromEvent ? s.days[todayKST()] : undefined;
  try {
    const setup = await generateHeroineSetup(
      { hint: day?.encounter.heroineHint, scene: day?.encounter.scene, concept: parsed.data.concept, gender: parsed.data.gender },
      describeProfile(s.profile),
    );
    return Response.json(setup);
  } catch (err) {
    console.error("AI 세팅 실패", err);
    return Response.json({ error: "AI가 설정을 만들지 못했어요. 다시 눌러 주세요." }, { status: 502 });
  }
}
