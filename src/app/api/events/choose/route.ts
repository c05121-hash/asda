import { z } from "zod";
import { todayKST } from "@/lib/events";
import { clampAffinity, getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { judgeFreeChoice } from "@/lib/encounter";
import { compatFor } from "@/lib/sim";
import { findCharacter } from "@/lib/store";

const schema = z.object({
  choice: z.number().int().min(0).max(2).optional(),
  /** 선택지 대신 직접 한 말·행동 */
  custom: z.string().trim().min(2, "두 글자 이상 적어 주세요.").max(120, "120자까지 적을 수 있어요.").optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

const REFUSED_TAIL = "\n\n…그런데 인사만 하고 맞팔은 오지 않았다. 상대가 보기엔 아직 뭔가 안 맞는 듯하다. 무엇을 보는 사람인지 알아내야 할 것 같다.";

/**
 * 선택 결과 판정 (서버에서만):
 * - good: 기존 히로인이면 맞팔 → DM 열림 (단, 상대 기준에 못 미치면 알게 된 사이로만). 새 인물이면 히로인 만들기 창이 뜬다.
 * - neutral: 서로 알게 됨(met) → 팔로우 요청은 보낼 수 있지만 맞팔은 다음 이벤트에서.
 * - bad: 호감도가 떨어진다.
 * 화면에 보이는 결과(outcomeText)와 실제 팔로우 상태는 여기서 함께 정해져 저장된다.
 */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "선택을 확인하세요." }, { status: 400 });
  if (parsed.data.choice === undefined && !parsed.data.custom) return Response.json({ error: "선택지를 고르거나 직접 적어 주세요." }, { status: 400 });
  const playerId = await getPlayerId();
  // 화면에 떠 있던 이벤트의 날짜로 찾는다 (고르기 직전에 공용 날짜가 넘어가도 그 이벤트로 처리). 최근 3일까지만
  const today = todayKST();
  const asked = parsed.data.date;
  const date = asked && asked <= today && (Date.parse(today) - Date.parse(asked)) / 86_400_000 <= 3 ? asked : today;

  // 이벤트가 잘 풀려도 수준이 안 맞으면 맞팔은 오지 않는다
  const before = await loadPlayer(playerId);
  const meetId = before.days[date]?.encounter.characterId;
  const meet = meetId ? await findCharacter(meetId, playerId) : null;
  const compat = meet ? compatFor(meet, before) : null;
  // 직접 입력: 그 사람·상황에 비춰 판정하고 상대의 실제 대사로 결과를 만든다 (잠금 밖에서 AI 호출)
  let judged: { fit: "good" | "neutral" | "bad"; outcome: string } | null = null;
  if (parsed.data.custom) {
    const d0 = before.days[date];
    if (!d0) return Response.json({ error: "오늘 이벤트를 먼저 시작하세요." }, { status: 400 });
    if (d0.chosen !== undefined) return Response.json({ error: "이미 선택했어요." }, { status: 409 });
    try {
      judged = await judgeFreeChoice(d0.encounter, parsed.data.custom, before, meet);
    } catch (err) {
      console.error("자유 입력 판정 실패", err);
      return Response.json({ error: "지금은 판정하지 못했어요. 다시 보내거나 선택지를 골라 주세요." }, { status: 502 });
    }
  }

  const out = await updatePlayer(playerId, async (s) => {
    const day = s.days[date];
    if (!day) return { error: "오늘 이벤트를 먼저 시작하세요.", status: 400 } as const;
    if (day.chosen !== undefined) return { error: "이미 선택했어요.", status: 409 } as const;
    let pick = parsed.data.choice !== undefined ? day.encounter.choices[parsed.data.choice] : null;
    if (judged) {
      pick = { text: parsed.data.custom!, fit: judged.fit };
      day.encounter.choices.push(pick);
      day.chosen = day.encounter.choices.length - 1;
    } else day.chosen = parsed.data.choice!;
    if (!pick) return { error: "선택을 확인하세요.", status: 400 } as const;
    day.result = pick.fit;
    const baseOutcome = judged ? judged.outcome : day.encounter.outcomes[pick.fit];
    day.outcomeText = baseOutcome;
    const id = day.encounter.characterId;
    const memory = `${day.encounter.title}: ${day.encounter.scene} 플레이어의 선택: "${pick.text}". 결과: ${day.outcomeText}`;

    if (id) {
      const prev = s.follows[id]?.status;
      if (pick.fit === "good" && compat && compat.romance && compat.score < 45 && prev !== "mutual") {
        // 대처는 좋았지만 상대 기준에 못 미침: 알게 된 사이로만. 나중에 수동 팔로우해도 궁합이 나아지기 전까지는 요청으로 남는다
        if (!prev || prev === "met") s.follows[id] = { status: "met", since: Date.now(), refused: true };
        s.affinity[id] = clampAffinity((s.affinity[id] ?? 5) + 3);
        day.outcomeText = `${baseOutcome}${REFUSED_TAIL}`;
        s.memories[id] ??= memory;
      } else if (pick.fit === "good") {
        s.follows[id] = { status: "mutual", since: Date.now() };
        s.affinity[id] = clampAffinity(Math.max(s.affinity[id] ?? 0, prev ? 30 : 20) + 5);
        s.memories[id] = memory;
      } else if (pick.fit === "neutral") {
        if (!prev) s.follows[id] = { status: "met", since: Date.now() };
        s.affinity[id] = clampAffinity((s.affinity[id] ?? 5) + 2);
        s.memories[id] ??= memory;
        // 무난하게 헤어졌어도, 첫인상·궁합이 좋으면 나중에 상대가 먼저 팔로우 요청을 보내기도 한다
        if ((!prev || prev === "met") && compat && compat.score >= 65 && Math.random() < 0.35) {
          s.follows[id] = { status: "request_in", since: Date.now() };
          day.outcomeText += "\n\n[헤어지고 조금 뒤, 그 사람이 팔로우 요청을 보냈다.]";
        }
      } else {
        if (!prev) s.follows[id] = { status: "met", since: Date.now() };
        // 대처가 별로였어도 원래 마음에 들던 사람이면 크게 깎이지 않는다 (같은 행동도 사람·사이에 따라 다르게)
        const forgiving = compat && compat.score >= 80 && Math.random() < 0.4;
        s.affinity[id] = clampAffinity((s.affinity[id] ?? 5) - (forgiving ? 2 : 5));
        if (forgiving) day.outcomeText += "\n\n[그래도 크게 신경 쓰는 눈치는 아니다.]";
      }
      if (pick.fit === "good" && s.follows[id]?.status === "mutual" && compat && !compat.romance) day.outcomeText += "\n\n[맞팔은 했지만, 이성으로 보는 느낌은 아니다.]";
    }
    return {
      date,
      result: pick.fit,
      outcome: day.outcomeText,
      characterId: id,
      // 새 인물과 잘 풀렸으면 히로인을 만들 차례
      needsHeroine: !id && pick.fit !== "bad",
      heroineHint: day.encounter.heroineHint,
      // 화면은 이 실제 상태로 '맞팔이 됐어요/알게 됐어요'를 보여 준다
      followStatus: id ? (s.follows[id]?.status ?? null) : null,
    };
  });

  if ("error" in out) return Response.json({ error: out.error }, { status: out.status });
  const c = out.characterId ? await findCharacter(out.characterId, playerId) : null;
  return Response.json({ ...out, character: c ? { id: c.id, name: c.name, imageUrl: c.imageUrl } : null });
}
