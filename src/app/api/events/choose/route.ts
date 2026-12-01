import { z } from "zod";
import { todayKST } from "@/lib/events";
import { clampAffinity, getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { compatFor } from "@/lib/sim";
import { findCharacter } from "@/lib/store";

const schema = z.object({ choice: z.number().int().min(0).max(2) });

/**
 * 선택 결과 판정 (서버에서만):
 * - good: 기존 히로인이면 맞팔 → DM 열림. 새 인물이면 히로인 만들기 창이 뜬다.
 * - neutral: 서로 알게 됨(met) → 팔로우 요청은 보낼 수 있지만 맞팔은 다음 이벤트에서.
 * - bad: 호감도가 떨어진다.
 */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "선택을 확인하세요." }, { status: 400 });
  const date = todayKST();
  const playerId = await getPlayerId();

  // 이벤트가 잘 풀려도 수준이 안 맞으면 맞팔은 오지 않는다
  const before = await loadPlayer(playerId);
  const meetId = before.days[date]?.encounter.characterId;
  const meet = meetId ? await findCharacter(meetId, playerId) : null;
  const compat = meet ? compatFor(meet, before) : null;

  const out = await updatePlayer(playerId, async (s) => {
    const day = s.days[date];
    if (!day) return { error: "오늘 이벤트를 먼저 시작하세요.", status: 400 } as const;
    if (day.chosen !== undefined) return { error: "이미 선택했어요.", status: 409 } as const;
    const pick = day.encounter.choices[parsed.data.choice];
    day.chosen = parsed.data.choice;
    day.result = pick.fit;
    const id = day.encounter.characterId;
    const memory = `${day.encounter.title}: ${day.encounter.scene} 플레이어의 선택: "${pick.text}". 결과: ${day.encounter.outcomes[pick.fit]}`;

    if (id) {
      const prev = s.follows[id]?.status;
      if (pick.fit === "good" && compat && compat.romance && compat.score < 45) {
        // 대처는 좋았지만 상대 기준에 못 미침: 팔로우만 받아 주고 맞팔은 안 해 줌
        if (!prev || prev === "met") s.follows[id] = { status: "met", since: Date.now() };
        s.affinity[id] = clampAffinity((s.affinity[id] ?? 5) + 3);
        s.memories[id] ??= memory;
        return {
          result: pick.fit,
          outcome: `${day.encounter.outcomes.good}\n\n…그런데 인사만 하고 맞팔은 오지 않았다. 상대가 보기엔 아직 뭔가 안 맞는 듯하다. 무엇을 보는 사람인지 알아내야 할 것 같다.`,
          characterId: id,
          needsHeroine: false,
          heroineHint: day.encounter.heroineHint,
          followStatus: s.follows[id]?.status,
        };
      }
      if (pick.fit === "good") {
        s.follows[id] = { status: "mutual", since: Date.now() };
        s.affinity[id] = clampAffinity(Math.max(s.affinity[id] ?? 0, prev ? 30 : 20) + 5);
        s.memories[id] = memory;
      } else if (pick.fit === "neutral") {
        if (!prev) s.follows[id] = { status: "met", since: Date.now() };
        s.affinity[id] = clampAffinity((s.affinity[id] ?? 5) + 2);
        s.memories[id] ??= memory;
      } else {
        if (!prev) s.follows[id] = { status: "met", since: Date.now() };
        s.affinity[id] = clampAffinity((s.affinity[id] ?? 5) - 5);
      }
    }
    return {
      result: pick.fit,
      outcome: day.encounter.outcomes[pick.fit],
      characterId: id,
      // 새 인물과 잘 풀렸으면 히로인을 만들 차례
      needsHeroine: !id && pick.fit !== "bad",
      heroineHint: day.encounter.heroineHint,
      followStatus: id ? s.follows[id]?.status : null,
    };
  });

  if ("error" in out) return Response.json({ error: out.error }, { status: out.status });
  const c = out.characterId ? await findCharacter(out.characterId, playerId) : null;
  return Response.json({ ...out, character: c ? { id: c.id, name: c.name, imageUrl: c.imageUrl } : null });
}
