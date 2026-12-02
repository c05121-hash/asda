import { z } from "zod";
import { GIFTS } from "@/lib/gifts";
import { clampAffinity, getPlayerId, updatePlayer } from "@/lib/player";
import { compatFor, ensureMoney } from "@/lib/sim";
import { findCharacter } from "@/lib/store";

const schema = z.object({ characterId: z.string().min(1).max(64), giftId: z.string().max(20), note: z.string().trim().max(100).optional() });

// 선물: 게임 머니로 사서 보낸다. 가격과 사이에 따라 호감도가 오른다 (너무 이르면 부담)
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  const gift = parsed.success ? GIFTS.find((g) => g.id === parsed.data.giftId) : undefined;
  if (!parsed.success || !gift) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const playerId = await getPlayerId();
  const c = await findCharacter(parsed.data.characterId, playerId);
  if (!c) return Response.json({ error: "없는 사람이에요." }, { status: 404 });
  return updatePlayer(playerId, (s) => {
    ensureMoney(s);
    if ((s.money ?? 0) < gift.price) return Response.json({ error: "돈이 부족해요." }, { status: 400 });
    s.money = Math.round(((s.money ?? 0) - gift.price) * 10) / 10;
    const aff = s.affinity[c.id] ?? 0;
    const cp = compatFor(c, s);
    let delta = gift.price <= 1 ? 1 : gift.price <= 5 ? 2 : gift.price <= 20 ? 3 : gift.price <= 100 ? 5 : 7;
    const heavy = gift.price >= 30 && aff < 35;
    if (heavy) delta = 1;
    if (!cp.romance) delta = Math.max(1, Math.round(delta / 2));
    s.affinity[c.id] = clampAffinity(aff + delta);
    (s.actions ??= {})[c.id] = {
      kind: "gift",
      at: Date.now(),
      text: `[선물] 사용자가 방금 ${gift.name}(${gift.price}만 원)을 보냈습니다.${parsed.data.note ? ` 같이 온 카드 메시지: "${parsed.data.note}"` : ""}${heavy ? " 아직 그리 친하지 않은데 비싼 선물이라 고맙지만 부담스럽습니다." : ""} 성격과 관계에 맞게 반응하세요.`,
    };
    return Response.json({ money: s.money, affinity: s.affinity[c.id], delta });
  });
}
