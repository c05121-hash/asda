import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { TopBar } from "@/components/AppShell";
import Avatar from "@/components/Avatar";
import { handleOf } from "@/lib/characters";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { allCharactersFor } from "@/lib/sim";

export const metadata = { title: "팔로워 · 팔로잉 · 다락" };

const LABEL = { mutual: "맞팔", follower: "나를 팔로우", request_in: "메시지 요청", requested: "요청함" } as const;

async function List({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await connection();
  const { tab: t } = await searchParams;
  const tab = t === "following" ? "following" : "followers";
  const playerId = await getPlayerId();
  const s = await loadPlayer(playerId);
  const chars = new Map((await allCharactersFor(playerId)).map((c) => [c.id, c]));
  // 팔로워: 나를 팔로우하는 캐릭터(맞팔 포함) + 이름 없는 일반 팔로워 수 / 팔로잉: 내가 팔로우하거나 요청한 캐릭터
  const want = tab === "followers" ? ["mutual", "follower", "request_in"] : ["mutual", "requested"];
  const rows = Object.entries(s.follows)
    .filter(([id, f]) => want.includes(f.status) && chars.has(id))
    .sort((a, b) => b[1].since - a[1].since)
    .map(([id, f]) => ({ c: chars.get(id)!, status: f.status as keyof typeof LABEL }));
  const crowd = tab === "followers" ? s.crowdFollowers : 0;
  const tabCls = (on: boolean) => `flex-1 border-b-2 py-3 text-center text-sm font-semibold ${on ? "border-paper" : "border-transparent text-mist"}`;
  return (
    <>
      <nav className="flex border-b border-line" aria-label="목록">
        <Link href="/me/follows?tab=followers" className={tabCls(tab === "followers")} aria-current={tab === "followers" ? "page" : undefined}>
          팔로워 {(rows.length + crowd).toLocaleString("ko-KR")}
        </Link>
        <Link href="/me/follows?tab=following" className={tabCls(tab === "following")} aria-current={tab === "following" ? "page" : undefined}>
          팔로잉
        </Link>
      </nav>
      <ul className="divide-y divide-line">
        {rows.map(({ c, status }) => (
          <li key={c.id}>
            <Link href={`/characters/${c.id}`} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={c.name} id={c.id} imageUrl={c.imageUrl} size={48} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{handleOf(c)}</span>
                <span className="block truncate text-sm text-mist">{c.name}</span>
              </span>
              <span className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold ${status === "mutual" ? "bg-ink-raised" : "border border-line text-mist"}`}>{LABEL[status]}</span>
            </Link>
          </li>
        ))}
        {crowd > 0 && <li className="px-4 py-4 text-sm text-mist">그 외 일반 팔로워 {crowd.toLocaleString("ko-KR")}명</li>}
        {rows.length === 0 && crowd === 0 && <li className="py-16 text-center text-sm text-mist">{tab === "followers" ? "아직 팔로워가 없어요." : "아직 팔로우하는 사람이 없어요."}</li>}
      </ul>
    </>
  );
}

export default function FollowsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  return (
    <>
      <TopBar title="팔로워 · 팔로잉" back="/me" />
      <main className="mx-auto w-full max-w-xl pb-16">
        <Suspense fallback={<p className="py-16 text-center text-mist">불러오는 중…</p>}>
          <List searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
