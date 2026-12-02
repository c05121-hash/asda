import { after } from "next/server";
import { deliverDueReplies } from "@/lib/dmReply";
import { z } from "zod";
import { overall } from "@/lib/compat";
import { loadClock } from "@/lib/clock";
import { dayOffset, todayKST } from "@/lib/events";
import { getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { birthdayWishes, checkUnread, deliverPending, ensureMoney, myStats, settleDay } from "@/lib/sim";
import { jobFrom } from "@/lib/careers";
import { profileSchema } from "@/lib/validation";

// 내 상태 (프로필, 팔로우, 호감도, 이벤트 기록, SNS, 경제). 결과 판정용 정보(fit)는 숨긴다.
export async function GET() {
  const id = await getPlayerId();
  await loadClock();
  await settleDay(id, todayKST());
  await deliverPending(id);
  // 때가 된 DM 답장 (보통은 서버 타이머가 먼저 보낸다)
  after(() => deliverDueReplies(id).catch((e) => console.error("답장 보내기 실패", e)));
  after(() => checkUnread(id).catch((e) => console.error("다시 연락 실패", e)));
  after(() => birthdayWishes(id).catch((e) => console.error("생일 축하 실패", e)));
  const s = await loadPlayer(id);
  const days = Object.fromEntries(
    Object.entries(s.days).map(([d, r]) => [
      d,
      {
        ...r,
        // 실제로 확정된 결과(맞팔 거절 등 포함). 예전 기록은 원래 결과문
        outcome: r.result ? (r.outcomeText ?? r.encounter.outcomes[r.result]) : undefined,
        encounter: { ...r.encounter, choices: r.encounter.choices.map((c) => ({ text: c.text })), outcomes: undefined },
      },
    ]),
  );
  const stats = myStats(s);
  return Response.json({
    dayOffset: dayOffset(),
    dates: s.dates ?? [],
    // 계정에 저장한 19세 이상 확인
    adultOk: Boolean(s.adultOk),
    profile: s.profile,
    follows: s.follows,
    affinity: s.affinity,
    days,
    avatarUrl: s.avatarUrl,
    face: s.face,
    isPublic: s.isPublic,
    posts: s.posts,
    stories: s.stories,
    crowdFollowers: s.crowdFollowers,
    notifications: s.notifications,
    // 답장 시각이 지났는데 아직 대화방을 안 열어서 못 받은 답장도 '새 메시지'로 센다
    // DM 사진 작업 (보내는 중 표시와 새로고침 뒤 복구용)
    photoJobs: s.photoJobs ?? {},
    inboxCount: Object.fromEntries(
      [...new Set([...Object.keys(s.inbox), ...Object.keys(s.replyPlans ?? {})])].map((k) => [k, (s.inbox[k]?.filter((m) => !m.ignored).length ?? 0) + ((s.replyPlans?.[k]?.replyAt ?? Infinity) <= Date.now() ? 1 : 0)]),
    ),
    partners: s.partners,
    reputation: s.reputation,
    money: s.money,
    job: s.job,
    investments: s.investments,
    bookings: s.bookings,
    donated: s.donated,
    stats,
    level: overall(stats),
  });
}

export async function PUT(req: Request) {
  const parsed = profileSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." }, { status: 400 });
  }
  await updatePlayer(await getPlayerId(), (s) => {
    // 재력 단계를 바꾸면 시작 자금도 다시 정한다
    if (s.profile?.wealth !== parsed.data.wealth) s.money = null;
    s.profile = parsed.data;
    // 고른 직업·직급으로 직장과 월급을 정한다 (월급은 하루치씩 들어온다)
    const job = jobFrom(parsed.data.jobId, parsed.data.jobRank);
    if (job) {
      s.job = job.salary > 0 || job.title ? job : null;
      s.profile.job = [job.company, job.title].filter(Boolean).join(" ");
    }
    ensureMoney(s);
  });
  return Response.json({ ok: true });
}

const patchSchema = z.object({
  isPublic: z.boolean().optional(),
  readNotifications: z.boolean().optional(),
  /** 월급 (만 원, 세전). 직장이 있을 때만 */
  jobSalary: z.number().int().min(0).max(100000).optional(),
  /** 19세 이상 확인 (계정에 저장) */
  adultOk: z.boolean().optional(),
});

/** 계정 공개 전환, 알림 읽음 처리 */
export async function PATCH(req: Request) {
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const out = await updatePlayer(await getPlayerId(), (s) => {
    if (parsed.data.jobSalary !== undefined) {
      if (!s.job) return { error: "직장이 없어요." };
      s.job = { ...s.job, salary: parsed.data.jobSalary };
    }
    if (parsed.data.isPublic !== undefined) s.isPublic = parsed.data.isPublic;
    if (parsed.data.adultOk !== undefined) s.adultOk = parsed.data.adultOk;
    if (parsed.data.readNotifications) for (const n of s.notifications) n.read = true;
    return null;
  });
  if (out?.error) return Response.json({ error: out.error }, { status: 409 });
  return Response.json({ ok: true });
}
