"use client";

import { useEffect, useRef, useState } from "react";
import type { PortalCategory, PortalItem } from "@/lib/portal";
import { usePlayer } from "./PlayerProvider";

const LABEL: Record<PortalCategory, string> = { travel: "여행", stay: "숙박", donate: "기부", job: "채용", invest: "투자", shop: "쇼핑", info: "정보" };
const ACTION: Record<PortalCategory, string | null> = { travel: "예약하기", stay: "예약하기", donate: "기부하기", job: "지원하기", invest: "투자하기", shop: "구매하기", info: null };
const QUICK = ["자동차 사기", "명품 시계", "옷 쇼핑", "아파트 매매", "제주도 2박 3일 여행", "강릉 바다 보이는 숙소", "유기동물 보호소 기부", "대기업 신입 채용", "주식 투자", "카페 아르바이트"];
const won = (n: number) => `${n.toLocaleString("ko-KR")}만 원`;

function priceText(i: PortalItem) {
  switch (i.category) {
    case "travel":
      return won(i.price);
    case "stay":
      return `1박 ${won(i.price)}`;
    case "donate":
      return `권장 ${won(i.price)}`;
    case "job":
      return `월 ${won(i.price)} · 요구 수준 ${i.tier}`;
    case "shop":
      return won(i.price);
    case "invest":
      return `최소 ${won(i.price)} · 위험도 ${"●".repeat(i.risk)}${"○".repeat(5 - i.risk)}`;
    default:
      return "";
  }
}

export default function Portal({ initialQuery = "" }: { initialQuery?: string }) {
  const { player, refresh } = usePlayer();
  const [q, setQ] = useState(initialQuery);
  const [results, setResults] = useState<PortalItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Record<string, string>>({});
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  // 산 물건: 자랑글을 올릴 수 있다
  const [bought, setBought] = useState<Record<string, string>>({});
  const [bragging, setBragging] = useState<string | null>(null);

  async function search(query: string) {
    if (!query.trim()) return;
    setQ(query);
    setLoading(true);
    setError(null);
    setNotice({});
    const res = await fetch("/api/portal/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: query }) });
    const data = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) return setError(data.error ?? "검색하지 못했어요.");
    setResults(data.results);
  }

  // 탐색 화면에서 검색어를 들고 넘어오면 바로 찾는다
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current || !initialQuery.trim()) return;
    ran.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 처음 한 번 검색
    search(initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  async function act(i: PortalItem) {
    const amount = Number(amounts[i.id]) || undefined;
    const res = await fetch("/api/portal/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: i.id, amount }) });
    const data = await res.json().catch(() => ({}));
    setNotice((n) => ({ ...n, [i.id]: data.message ?? data.error ?? "처리하지 못했어요." }));
    if (data.ownedId) setBought((b) => ({ ...b, [i.id]: data.ownedId }));
    refresh();
  }

  /** 산 물건 자랑글: 물건 사진을 만들어 내 피드에 올린다 */
  async function brag(itemId: string, ownedId: string) {
    setBragging(itemId);
    const res = await fetch("/api/me/brag", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ownedId }) });
    const data = await res.json().catch(() => ({}));
    setBragging(null);
    setNotice((n) => ({ ...n, [itemId]: res.ok ? "자랑글을 올렸어요! 맞팔 친구들이 곧 반응할 거예요." : (data.error ?? "올리지 못했어요.") }));
    if (res.ok) setBought((b) => ({ ...b, [itemId]: "" }));
    refresh();
  }

  async function sell(id: string) {
    await fetch("/api/portal/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sell: id }) });
    refresh();
  }

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          search(q);
        }}
        role="search"
        className="flex gap-2"
      >
        <label htmlFor="q" className="sr-only">
          검색어
        </label>
        <input
          id="q"
          value={q}
          maxLength={60}
          onChange={(e) => setQ(e.target.value)}
          placeholder="여행, 숙소, 채용, 투자, 기부…"
          className="h-13 min-w-0 flex-1 rounded-2xl border-2 border-paper bg-ink-raised px-5 text-lg placeholder:text-mist/60 focus:outline-none"
        />
        <button type="submit" disabled={loading} className="h-13 shrink-0 rounded-2xl bg-brand px-6 font-semibold text-white disabled:opacity-50">
          검색
        </button>
      </form>
      <ul className="mt-3 flex flex-wrap gap-2">
        {QUICK.map((k) => (
          <li key={k}>
            <button type="button" onClick={() => search(k)} className="rounded-full border border-line px-3 py-1.5 text-sm text-mist hover:text-paper">
              {k}
            </button>
          </li>
        ))}
      </ul>

      <p className="mt-6 text-sm text-mist">
        내 게임 머니 <span className="font-semibold text-paper tabular-nums">{won(player?.money ?? 0)}</span>
        {player?.job && (
          <>
            {" "}· 직장 <span className="text-paper">{player.job.company}</span> (월 {won(player.job.salary)})
          </>
        )}
      </p>

      {loading && <p className="mt-8 text-mist" role="status">검색하는 중…</p>}
      {error && <p role="alert" className="mt-8 text-lamp-ink">{error}</p>}

      {results && !loading && (
        <ol className="mt-6 divide-y divide-line">
          {results.map((i) => (
            <li key={i.id} className="py-5">
              <p className="text-xs text-mist">
                <span className="mr-2 rounded bg-ink-raised px-1.5 py-0.5 text-paper">{LABEL[i.category]}</span>
                {i.provider}
                {i.place && ` · ${i.place}`}
              </p>
              <h3 className="mt-1.5 text-lg font-semibold">{i.title}</h3>
              <p className="mt-1 text-mist">{i.description}</p>
              {priceText(i) && <p className="mt-2 text-sm tabular-nums">{priceText(i)}</p>}
              {ACTION[i.category] && (
                <div className="mt-3 flex items-center gap-2">
                  {(i.category === "donate" || i.category === "invest") && (
                    <>
                      <label htmlFor={`amt-${i.id}`} className="sr-only">금액 (만 원)</label>
                      <input
                        id={`amt-${i.id}`}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        placeholder={String(i.price || 10)}
                        value={amounts[i.id] ?? ""}
                        onChange={(e) => setAmounts((a) => ({ ...a, [i.id]: e.target.value }))}
                        className="h-10 w-28 rounded-lg border border-line bg-ink-raised px-3 tabular-nums"
                      />
                      <span className="text-sm text-mist">만 원</span>
                    </>
                  )}
                  <button type="button" onClick={() => act(i)} className="h-10 rounded-lg bg-ink-raised px-4 text-sm font-semibold text-lamp-ink">
                    {ACTION[i.category]}
                  </button>
                </div>
              )}
              {notice[i.id] && <p className="mt-2 text-sm" role="status">{notice[i.id]}</p>}
              {bought[i.id] && (
                <button type="button" onClick={() => brag(i.id, bought[i.id])} disabled={bragging === i.id} className="mt-2 h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
                  {bragging === i.id ? "사진 찍는 중… (30초~1분)" : "자랑글 올리기"}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}

      {!!player?.investments.length && (
        <section className="mt-12">
          <h2 className="font-semibold">내 투자</h2>
          <ul className="mt-3 divide-y divide-line/60">
            {player.investments.map((inv) => {
              const gain = inv.value - inv.principal;
              return (
                <li key={inv.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="flex-1">{inv.name}</span>
                  <span className="tabular-nums">{won(inv.value)}</span>
                  <span className={`w-20 text-right tabular-nums ${gain >= 0 ? "text-lamp-ink" : "text-mist"}`}>
                    {gain >= 0 ? "+" : ""}
                    {gain.toLocaleString("ko-KR")}
                  </span>
                  <button type="button" onClick={() => sell(inv.id)} className="text-mist hover:text-paper">
                    정리
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!!player?.bookings.length && (
        <section className="mt-12">
          <h2 className="font-semibold">예약 내역</h2>
          <ul className="mt-3 divide-y divide-line/60 text-sm">
            {player.bookings.map((b) => (
              <li key={b.id} className="flex gap-3 py-2.5">
                <span className="text-mist">{b.date}</span>
                <span className="flex-1">{b.title}</span>
                <span className="tabular-nums">{won(b.price)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
