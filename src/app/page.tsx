import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { HomeTopBar } from "@/components/AppShell";
import Avatar from "@/components/Avatar";
import PostCard from "@/components/PostCard";
import JobStatus from "@/components/JobStatus";
import Stories from "@/components/Stories";
import TodayStrip from "@/components/TodayStrip";
import { handleOf } from "@/lib/characters";
import { formatKoreanDate, nowMs, todayKST } from "@/lib/events";
import { homeFeed } from "@/lib/feedData";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { allCharactersFor } from "@/lib/sim";

async function Feed() {
  await connection();
  const id = await getPlayerId();
  const s = await loadPlayer(id);
  const { items, suggested } = await homeFeed(id, s);
  const now = nowMs();
  return (
    <>
      {items.map((p, i) => (
        <PostCard key={p.key} item={p} now={now} priority={i === 0} />
      ))}
      {items.length === 0 && (
        <div className="px-6 py-10 text-center">
          <p className="font-semibold">아직 팔로우한 사람이 없어요</p>
          <p className="mt-1 text-sm text-mist">오늘의 이벤트에서 사람을 만나 팔로우하면 여기에 게시물이 올라와요.</p>
        </div>
      )}
      {suggested.length > 0 && (
        <>
          <h2 className="px-3 pt-6 pb-2 font-semibold md:px-0">추천 게시물</h2>
          {suggested.map((p) => (
            <PostCard key={p.key} item={p} now={now} />
          ))}
        </>
      )}
    </>
  );
}

/** PC 오른쪽: 내 계정과 추천 계정 */
async function Rail() {
  await connection();
  const id = await getPlayerId();
  const s = await loadPlayer(id);
  const chars = (await allCharactersFor(id)).filter((c) => !s.follows[c.id] && c.creatorId === "system").slice(0, 5);
  return (
    <aside className="sticky top-0 hidden w-[320px] shrink-0 pt-9 xl:block">
      {s.profile && (
        <Link href="/me" className="flex items-center gap-3">
          <Avatar name={s.profile.nickname} id="me" imageUrl={s.avatarUrl} size={44} />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-semibold">{s.profile.nickname}</span>
            <span className="block truncate text-sm text-mist">{s.profile.job || `${s.profile.age}세`}</span>
          </span>
        </Link>
      )}
      {chars.length > 0 && (
        <>
          <p className="mt-6 mb-2 text-sm font-semibold text-mist">회원님을 위한 추천</p>
          <ul className="space-y-3">
            {chars.map((c) => (
              <li key={c.id}>
                <Link href={`/characters/${c.id}`} className="flex items-center gap-3">
                  <Avatar name={c.name} id={c.id} imageUrl={c.imageUrl} size={36} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-sm font-semibold">{handleOf(c)}</span>
                    <span className="block truncate text-xs text-mist">{c.job}</span>
                  </span>
                  <span className="text-xs font-semibold text-lamp-ink">보기</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-8 text-xs text-mist">다락 · 게임 속 인물과 사건은 모두 가상이에요.</p>
    </aside>
  );
}

async function TodayRow() {
  await connection();
  const date = todayKST();
  return <TodayStrip date={date} label={formatKoreanDate(date)} />;
}

export default function Home() {
  return (
    <>
      <HomeTopBar />
      <div className="mx-auto flex w-full max-w-[880px] justify-center gap-16 md:px-8">
        <main className="w-full max-w-[470px] md:pt-6">
          <div className="border-b border-line pt-1 pb-3 md:border-0">
            <Stories withMe />
          </div>
          <div className="pt-3">
            <JobStatus />
          </div>
          <div className="mt-3 mb-2 md:mb-4">
            <Suspense fallback={<div className="mx-3 h-[66px] rounded-xl border border-line md:mx-0" />}>
              <TodayRow />
            </Suspense>
          </div>
          <Suspense fallback={<p className="px-4 py-10 text-center text-mist">불러오는 중…</p>}>
            <Feed />
          </Suspense>
        </main>
        <Suspense fallback={null}>
          <Rail />
        </Suspense>
      </div>
    </>
  );
}
