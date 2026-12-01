import { z } from "zod";
import { randomUUID } from "node:crypto";
import { statsNear } from "@/lib/compat";
import { normalizeLook } from "@/lib/lookGen";
import { lookSchema } from "@/lib/lookSchema";
import { saveDraftLook } from "@/lib/lookStore";
import type { Look, LookBasics } from "@/lib/lookTypes";
import { generateDraftProfile } from "@/lib/photoPipeline";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { myStats } from "@/lib/sim";

const schema = z.object({
  style: z.enum(["anime", "realistic"]),
  name: z.string().trim().min(1, "이름을 먼저 입력하세요.").max(30),
  tagline: z.string().trim().min(1, "한 줄 소개를 먼저 입력하세요.").max(60),
  description: z.string().trim().max(1100).optional(),
  personality: z.string().trim().max(1000).optional(),
  scenario: z.string().trim().max(1000).optional(),
  gender: z.enum(["남성", "여성"]).optional(),
  age: z.coerce.number().int().min(19, "등장인물은 만 19세 이상이어야 해요.").max(99).optional(),
  job: z.string().trim().max(40).optional(),
  hobbies: z.array(z.string().trim().max(20)).max(5).optional(),
  /** AppearanceEditor에서 고친 외형 초안 (없으면 기본 정보로 자동 생성) */
  look: lookSchema.optional(),
  /** 이벤트에서 만난 인물: 외모 수준을 내 수준 근처로 */
  matchMe: z.boolean().optional(),
});

// 캐릭터를 저장하기 전에 프로필 이미지를 만든다.
// 외형 초안 → 기준 정면 이미지 → 그 정면을 참고한 프로필 사진(평소 촬영 성향의 프로필 유형).
// 응답의 look을 캐릭터 저장 때 같이 보내면 되고, 안 보내도 이미지 URL로 초안을 찾아 붙인다.
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." }, { status: 400 });
  }
  const d = parsed.data;
  const looks = d.matchMe ? statsNear(myStats(await loadPlayer(await getPlayerId())), randomUUID(), 10).looks : undefined;
  // 예전 만들기 화면은 "22세, 직업. 소개" 형태로 설명에 나이·직업을 붙여 보낸다
  const m = d.description?.match(/^(\d{2})세, (?:(.+?)\. )?/);
  const basics: LookBasics = {
    name: d.name,
    age: Math.max(19, d.age ?? (m ? Number(m[1]) : 24)),
    gender: d.gender ?? "여성",
    job: d.job ?? m?.[2],
    hobbies: d.hobbies,
    description: d.description,
    personality: d.personality,
    imageStyle: "realistic",
    looks,
  };
  try {
    const draft = d.look ? normalizeLook(d.look as Look, basics).look : null;
    const { url, look, qa } = await generateDraftProfile(basics, draft);
    await saveDraftLook(url, look);
    return Response.json({ url, look, qa }, { status: 201 });
  } catch (err) {
    console.error("이미지 생성 실패", err instanceof Error ? err.message : err);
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
