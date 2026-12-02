import { z } from "zod";
import { canEditLook, isDevTools } from "@/lib/devtools";
import { SHOT_KINDS } from "@/lib/lookTypes";
import { SLOTS } from "@/lib/outfit";
import { takePhoto } from "@/lib/photoPipeline";
import { getPlayerId } from "@/lib/player";
import { findCharacter } from "@/lib/store";

const schema = z.object({
  kind: z.enum(SHOT_KINDS),
  /** 장면 (영어, 선택) */
  scene: z.string().trim().max(400).optional(),
  /** ootd_full: 거울 / 친구가 찍음 */
  variant: z.enum(["mirror", "friend"]).optional(),
  /** 시간대 (없으면 지금) */
  slot: z.enum(SLOTS).optional(),
  /** 이 구도 카드로 (references.ts의 id) */
  card: z.string().trim().max(60).optional(),
  /** 이 호감도의 DM이라고 보고 찍는다 (쌩얼·노출 정도 확인용) */
  affinity: z.number().int().min(0).max(100).optional(),
  /** 어디에 올리는 사진처럼 찍을지 (노출 정도가 달라진다. 기본: DM처럼) */
  as: z.enum(["dm", "story", "feed"]).optional(),
});

// 사진 종류 하나를 미리 만들어 보고 품질 점수를 확인한다 (외형 편집 화면용). 30초~1분 걸린다.
export async function POST(req: Request, ctx: RouteContext<"/api/looks/[id]/preview">) {
  const { id } = await ctx.params;
  const playerId = await getPlayerId();
  const c = await findCharacter(id, playerId);
  if (!c) return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
  if (!canEditLook(c, playerId)) return Response.json({ error: "수정 권한이 없습니다." }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  try {
    const { as, ...rest } = parsed.data;
    const { url, meta } = await takePhoto(c, { ...rest, purpose: as ?? "preview" });
    return Response.json(
      {
        url,
        qa: meta.qa,
        attempts: meta.attempts,
        makeup: meta.makeup,
        exposure: meta.exposure,
        // 프롬프트·참고 이미지는 개발자 도구에서만
        ...(isDevTools() ? { meta: { id: meta.id, prompt: meta.prompt, refs: meta.refs, cards: meta.cards, model: meta.model, ms: meta.ms } } : {}),
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("미리보기 생성 실패", err instanceof Error ? err.message : err);
    const status = (err as { status?: number }).status === 429 ? 429 : 502;
    return Response.json({ error: status === 429 ? "지금 이미지 요청이 많아요. 잠시 후 다시 시도해 주세요." : "미리보기를 만들지 못했어요." }, { status });
  }
}
