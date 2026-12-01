"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import Avatar from "./Avatar";
import { SearchIcon } from "./icons";

export type Account = { id: string; handle: string; name: string; sub: string; imageUrl: string | null; tags: string[] };

/** 탐색 탭 맨 위 검색창: 계정을 찾고, 그 밖의 검색은 누리 검색으로 넘긴다 */
export default function ExploreSearch({ accounts, children }: { accounts: Account[]; children: React.ReactNode }) {
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const term = q.trim().toLowerCase();
  const found = useMemo(
    () =>
      term
        ? accounts.filter((a) => [a.handle, a.name, a.sub, ...a.tags].some((t) => t.toLowerCase().includes(term))).slice(0, 20)
        : accounts.slice(0, 8),
    [accounts, term],
  );
  const searching = focused || term.length > 0;

  return (
    <>
      <div className="sticky top-0 z-20 flex items-center gap-3 bg-ink px-3 py-2 md:px-0 md:pt-6">
        <label className="flex h-9 flex-1 items-center gap-2 rounded-lg bg-ink-raised px-3">
          <SearchIcon className="size-4 text-mist" />
          <span className="sr-only">검색</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onFocus={() => setFocused(true)}
            placeholder="검색"
            className="min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-mist focus:outline-none"
          />
        </label>
        {searching && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              setFocused(false);
            }}
            className="text-sm font-semibold"
          >
            취소
          </button>
        )}
      </div>

      {searching ? (
        <div className="px-3 md:px-0">
          {!term && <p className="pt-2 pb-1 font-semibold">이 동네 사람들</p>}
          <ul>
            {found.map((a) => (
              <li key={a.id}>
                <Link href={`/characters/${a.id}`} className="flex items-center gap-3 py-2">
                  <Avatar name={a.name} id={a.id} imageUrl={a.imageUrl} size={44} />
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-sm font-semibold">{a.handle}</span>
                    <span className="block truncate text-sm text-mist">
                      {a.name} · {a.sub}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {term && (
            <Link href={`/search?q=${encodeURIComponent(q.trim())}`} className="mt-2 flex items-center gap-3 border-t border-line py-3">
              <span className="grid size-11 place-items-center rounded-full border border-line">
                <SearchIcon className="size-5" />
              </span>
              <span className="text-sm">
                누리에서 <span className="font-semibold">&lsquo;{q.trim()}&rsquo;</span> 검색 <span className="text-mist">· 여행, 숙소, 채용, 투자, 기부</span>
              </span>
            </Link>
          )}
          {term && found.length === 0 && <p className="py-6 text-center text-sm text-mist">찾는 계정이 없어요.</p>}
        </div>
      ) : (
        children
      )}
    </>
  );
}
