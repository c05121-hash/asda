import { z } from "zod";
import { randomUUID } from "node:crypto";
import { generateAvatar, saveAvatar } from "@/lib/avatar";
import { statsNear } from "@/lib/compat";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { myStats } from "@/lib/sim";

const schema = z.object({
  style: z.enum(["anime", "realistic"]),
  name: z.string().trim().min(1, "이름을 먼저 입력하세요.").max(30),
  tagline: z.string().trim().min(1, "한 줄 소개를 먼저 입력하세요.").max(60),
  description: z.string().trim().max(1000).optional(),
  personality: z.string().trim().max(1000).optional(),
  scenario: z.string().trim().max(1000).optional(),
  gender: z.enum(["남성", "여성"]).optional(),
  /** 이벤트에서 만난 인물: 외모 수준을 내 수준 근처로 */
  matchMe: z.boolean().optional(),
});

// 캐릭터 설명으로 프로필 이미지를 생성해 저장하고 URL을 돌려준다
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." }, { status: 400 });
  }
  const { style, matchMe, ...subject } = parsed.data;
  const looks = matchMe ? statsNear(myStats(await loadPlayer(await getPlayerId())), randomUUID(), 10).looks : undefined;
  try {
    const url = await saveAvatar(await generateAvatar({ ...subject, looks }, style));
    return Response.json({ url }, { status: 201 });
  } catch (err) {
    console.error("이미지 생성 실패", err);
    const status = (err as { status?: number }).status === 429 ? 429 : 502;
    return Response.json(
      {
        error:
          status === 429
            ? "지금 이미지 요청이 많아요. 잠시 후 다시 만들어 주세요."
            : "이미지를 만들지 못했어요. 소개 문구를 조금 바꿔서 다시 시도해 주세요.",
      },
      { status },
    );
  }
}
