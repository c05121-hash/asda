import { randomUUID } from "node:crypto";
import { z } from "zod";
import { todayKST } from "@/lib/events";
import { clampAffinity, getPlayerId, updatePlayer } from "@/lib/player";
import { findItem } from "@/lib/portal";
import { ensureMoney, myStats, notify } from "@/lib/sim";

const schema = z.union([
  z.object({ id: z.string().min(1).max(16), amount: z.number().int().min(1).max(10_000_000).optional() }),
  z.object({ sell: z.string().min(1).max(16) }),
]);

/** 검색 결과로 할 수 있는 행동: 예약, 기부, 지원, 투자, 투자 회수. 모두 게임 머니. */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const playerId = await getPlayerId();
  const body = parsed.data;

  if ("sell" in body) {
    const out = await updatePlayer(playerId, (s) => {
      const inv = s.investments.find((i) => i.id === body.sell);
      if (!inv) return null;
      s.investments = s.investments.filter((i) => i.id !== inv.id);
      s.money = (s.money ?? 0) + inv.value;
      const gain = inv.value - inv.principal;
      notify(s, { kind: "money", text: `${inv.name} 정리: ${gain >= 0 ? "+" : ""}${gain.toLocaleString("ko-KR")}만 원` });
      return { money: s.money, gain };
    });
    return out ? Response.json(out) : Response.json({ error: "투자 내역을 찾을 수 없어요." }, { status: 404 });
  }

  const item = findItem(playerId, body.id);
  if (!item) return Response.json({ error: "검색 결과가 만료됐어요. 다시 검색해 주세요." }, { status: 410 });

  const out = await updatePlayer(playerId, (s) => {
    ensureMoney(s);
    const money = s.money ?? 0;
    const pay = (n: number) => {
      if (n > money) return false;
      s.money = money - n;
      return true;
    };
    switch (item.category) {
      case "travel":
      case "stay": {
        if (!pay(item.price)) return { error: "게임 머니가 부족해요." };
        s.bookings.unshift({ id: randomUUID().slice(0, 8), kind: item.category, title: item.title, place: item.place, date: todayKST(), price: item.price });
        // 연인이 있으면 같이 가는 걸로 친다
        for (const p of s.partners) s.affinity[p] = clampAffinity((s.affinity[p] ?? 50) + 8);
        notify(s, { kind: "money", text: `${item.title} 예약 완료 (-${item.price.toLocaleString("ko-KR")}만 원)${s.partners.length ? " · 연인과 함께 가요" : ""}` });
        return { ok: true, message: "예약했어요. 여행 사진을 스토리에 올려 보세요." };
      }
      case "donate": {
        const amount = body.amount ?? item.price ?? 10;
        if (!pay(amount)) return { error: "게임 머니가 부족해요." };
        s.donated += amount;
        const rep = Math.min(15, Math.max(1, Math.ceil(amount / 30)));
        s.reputation = Math.min(100, s.reputation + rep);
        notify(s, { kind: "money", text: `${item.provider}에 ${amount.toLocaleString("ko-KR")}만 원 기부 · 평판 +${rep}` });
        return { ok: true, message: `기부했어요. 평판이 ${rep}점 올랐어요.` };
      }
      case "job": {
        const st = myStats(s);
        const mine = st.education * 0.5 + st.career * 0.3 + st.looks * 0.05 + s.reputation * 0.15;
        const chance = Math.max(0.05, Math.min(0.95, 0.5 + (mine - item.tier) / 40));
        if (Math.random() < chance) {
          s.job = { title: item.title, company: item.provider, tier: item.tier, salary: item.price };
          // 프로필의 직업도 같이 바꾼다 (상태창·대화에서 같은 직업으로 보이게)
          if (s.profile) s.profile = { ...s.profile, job: `${item.provider} ${item.title}`, jobId: undefined, jobRank: undefined };
          notify(s, { kind: "job", text: `${item.provider} 합격! 월급 ${item.price.toLocaleString("ko-KR")}만 원` });
          return { ok: true, message: `합격했어요! (합격 확률 ${Math.round(chance * 100)}%) 직업 점수가 ${item.tier}점이 됐어요.` };
        }
        notify(s, { kind: "job", text: `${item.provider} 불합격` });
        return { ok: false, message: `아쉽게 떨어졌어요. (합격 확률 ${Math.round(chance * 100)}%) 학력이나 경력을 올려 보세요.` };
      }
      case "shop": {
        if (!pay(item.price)) return { error: "게임 머니가 부족해요." };
        const owned = { id: randomUUID().slice(0, 8), goods: item.goods ?? "etc", title: item.title, provider: item.provider, price: item.price, at: Date.now() };
        (s.owned ??= []).unshift(owned);
        notify(s, { kind: "money", text: `${item.provider} ${item.title} 구매 · -${item.price.toLocaleString("ko-KR")}만 원` });
        return { ok: true, message: "샀어요! 자랑글을 올릴 수 있어요.", ownedId: owned.id, goods: owned.goods };
      }
      case "invest": {
        const amount = Math.max(body.amount ?? item.price, item.price);
        if (!pay(amount)) return { error: "게임 머니가 부족해요." };
        s.investments.push({ id: randomUUID().slice(0, 8), name: item.title, kind: item.provider, principal: amount, value: amount, risk: item.risk });
        notify(s, { kind: "money", text: `${item.title}에 ${amount.toLocaleString("ko-KR")}만 원 투자` });
        return { ok: true, message: "투자했어요. 매일 위험도만큼 오르내려요." };
      }
      default:
        return { error: "이 결과로는 할 수 있는 게 없어요." };
    }
  });
  if ("error" in out) return Response.json(out, { status: 400 });
  return Response.json(out);
}
