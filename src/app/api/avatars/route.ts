import { z } from "zod";
import { randomUUID } from "node:crypto";
import { statsNear } from "@/lib/compat";
import { normalizeLook } from "@/lib/lookGen";
import { lookSchema } from "@/lib/lookSchema";
import { saveDraftLook } from "@/lib/lookStore";
import type { Look, LookBasics } from "@/lib/lookTypes";
import { generateDraftProfile } from "@/lib/photoPipeline";
import { JobCancelled, jobScope } from "@/lib/imageQueue";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { myStats } from "@/lib/sim";

type AvatarJob = { state: "running" | "done" | "error" | "cancelled"; startedAt: number; url?: string; look?: Look; qa?: unknown; error?: string; ctrl?: AbortController };
const cancelCtrl = new Map<string, AbortController>();
// 서버가 켜져 있는 동안의 작업 목록 (개발 서버 HMR에도 하나만)
const jobStore = () => ((globalThis as unknown as { __darakAvatarJobs?: Map<string, AvatarJob> }).__darakAvatarJobs ??= new Map());

/** 만들기 취소: 진행 중인 이미지 요청을 멈춘다 */
export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("job") ?? "";
  const ctrl = cancelCtrl.get(id);
  if (ctrl) ctrl.abort();
  const j = jobStore().get(id);
  if (j && j.state === "running") jobStore().set(id, { ...j, state: "cancelled", error: "만들기를 취소했어요." });
  return Response.json({ ok: true });
}

/** 이미지 작업 상태: running이면 아직 그리는 중 */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("job") ?? "";
  const j = jobStore().get(id);
  if (!j) return Response.json({ state: "error", error: "작업을 찾을 수 없어요. 다시 만들어 주세요." }, { status: 404 });
  return Response.json(j, { headers: { "Cache-Control": "no-store" } });
}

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
  // 이미지는 몇 분 걸릴 수 있어서(고품질 모델 + 정면 후보 여러 장) 요청을 붙잡지 않고 작업으로 돌린다.
  // 화면은 GET ?job=ID로 몇 초마다 확인한다 (휴대폰 화면이 꺼지거나 연결이 끊겨도 실패하지 않는다)
  const jobId = randomUUID().slice(0, 12);
  const jobs = jobStore();
  // 취소하면 이 작업의 이미지 요청이 모두 멈춘다 (jobScope 문맥으로 연결)
  const ctrl = new AbortController();
  cancelCtrl.set(jobId, ctrl);
  jobs.set(jobId, { state: "running", startedAt: Date.now() });
  jobScope.run({ signal: ctrl.signal }, async () => {
    try {
      const draft = d.look ? normalizeLook(d.look as Look, basics).look : null;
      const { url, look, qa } = await generateDraftProfile(basics, draft);
      await saveDraftLook(url, look);
      if (ctrl.signal.aborted) return; // 취소된 뒤에 끝났으면 결과는 버린다
      jobs.set(jobId, { state: "done", startedAt: Date.now(), url, look, qa });
    } catch (err) {
      if (err instanceof JobCancelled || ctrl.signal.aborted) {
        jobs.set(jobId, { state: "cancelled", startedAt: Date.now(), error: "만들기를 취소했어요." });
        return;
      }
      console.error("이미지 생성 실패", err instanceof Error ? err.message : err);
      const status = (err as { status?: number }).status === 429 ? 429 : 502;
      jobs.set(jobId, { state: "error", startedAt: Date.now(), error: status === 429 ? "지금 이미지 요청이 많아요. 잠시 후 다시 만들어 주세요." : "이미지를 만들지 못했어요. 소개 문구를 조금 바꿔서 다시 시도해 주세요." });
    }
    cancelCtrl.delete(jobId);
    // 오래된 작업은 30분 뒤 지운다
    setTimeout(() => jobs.delete(jobId), 30 * 60_000);
  });
  return Response.json({ job: jobId }, { status: 202 });
}
