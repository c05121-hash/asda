import { getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { profileSchema } from "@/lib/validation";

// 내 상태 (프로필, 팔로우, 호감도, 이벤트 기록). 결과 판정용 정보(fit)는 숨긴다.
export async function GET() {
  const s = await loadPlayer(await getPlayerId());
  const days = Object.fromEntries(
    Object.entries(s.days).map(([d, r]) => [
      d,
      {
        ...r,
        outcome: r.result ? r.encounter.outcomes[r.result] : undefined,
        encounter: { ...r.encounter, choices: r.encounter.choices.map((c) => ({ text: c.text })), outcomes: undefined },
      },
    ]),
  );
  return Response.json({ profile: s.profile, follows: s.follows, affinity: s.affinity, days });
}

export async function PUT(req: Request) {
  const parsed = profileSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." }, { status: 400 });
  }
  await updatePlayer(await getPlayerId(), (s) => {
    s.profile = parsed.data;
  });
  return Response.json({ ok: true });
}
