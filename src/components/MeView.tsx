"use client";

import Link from "next/link";
import { useEffect } from "react";
import { LockIcon, MenuIcon, PlusSquareIcon } from "./icons";
import { usePlayer } from "./PlayerProvider";
import { grayButton, Highlights, ProfileHead, ProfileTabs } from "./ProfileView";

const DAY = 86_400_000;

/** 내 프로필 맨 위 줄: 자물쇠(비공개) + 닉네임, 만들기, 메뉴 */
function MeTopBar() {
  const { player } = usePlayer();
  const name = player?.profile?.nickname ?? "";
  return (
    <header className="sticky top-0 z-20 mx-auto flex h-12 w-full max-w-[935px] items-center justify-between border-b border-line bg-ink px-4 md:h-14 md:border-0 md:px-8">
      <h1 className="flex min-w-0 items-center gap-1 text-xl font-bold">
        {player && !player.isPublic && <LockIcon className="size-4" title="비공개 계정" />}
        <span className="truncate">{name}</span>
      </h1>
      <div className="flex items-center gap-5">
        <Link href="/create" aria-label="만들기">
          <PlusSquareIcon className="size-[26px]" />
        </Link>
        <Link href="/me/status" aria-label="내 상태">
          <MenuIcon className="size-[26px]" />
        </Link>
      </div>
    </header>
  );
}

export default function MeView({ created, createdCount, now }: { created: React.ReactNode; createdCount: number; now: number }) {
  const { player, refresh } = usePlayer();

  // 게시물을 올린 직후에는 반응이 천천히 들어오므로 잠깐 다시 불러온다
  useEffect(() => {
    const last = Math.max(0, ...(player?.posts ?? []).map((p) => p.at), ...(player?.stories ?? []).map((s) => s.at));
    if (!last || now - last > 90_000) return;
    const t = setInterval(refresh, 6000);
    const stop = setTimeout(() => clearInterval(t), 60_000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [player?.posts, player?.stories, now, refresh]);

  if (!player?.profile) {
    return (
      <>
        <MeTopBar />
        <p className="px-4 py-16 text-center text-mist">불러오는 중…</p>
      </>
    );
  }

  const p = player;
  const prof = p.profile!;
  const charFollowers = Object.values(p.follows).filter((f) => f.status === "mutual" || f.status === "follower" || f.status === "request_in").length;
  const following = Object.values(p.follows).filter((f) => f.status === "mutual" || f.status === "requested").length;
  const liveStory = p.stories.some((s) => now - s.at < DAY);
  const posts = [...p.posts].sort((a, b) => b.at - a.at);

  return (
    <>
      <MeTopBar />
      <main className="mx-auto w-full max-w-[935px] pb-10 md:px-8">
        <ProfileHead
          name={prof.nickname}
          id="me"
          avatar={p.avatarUrl}
          ring={liveStory}
          stats={{ posts: p.posts.length, followers: p.crowdFollowers + charFollowers, following }}
          sub={[`${prof.age}세`, p.job ? `${p.job.company} ${p.job.title}` : prof.job].filter(Boolean).join(" · ")}
          bio={prof.intro}
          actions={
            <>
              <Link href="/me/edit" className={grayButton}>
                프로필 편집
              </Link>
              <Link href="/me/status" className={grayButton}>
                내 상태
              </Link>
            </>
          }
          note={!p.avatarUrl ? "프로필 사진을 올리면 얼굴상을 분석해서 상대의 이상형과 비교해요." : undefined}
        />
        <Highlights
          items={p.stories
            .slice()
            .sort((a, b) => b.at - a.at)
            .slice(0, 12)
            .map((s) => ({ id: s.id, title: new Date(s.at).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric", timeZone: "Asia/Seoul" }), image: s.imageUrl, caption: s.caption }))}
          leading={
            <li>
              <Link href="/create/post?kind=story" className="flex w-[66px] flex-col items-center gap-1">
                <span className="grid size-[64px] place-items-center rounded-full border border-line text-3xl leading-none font-light">+</span>
                <span className="w-full truncate text-center text-xs">새로 만들기</span>
              </Link>
            </li>
          }
        />
        <ProfileTabs
          grid={posts.map((x) => ({ href: `/p/me/${x.id}`, image: x.imageUrl, alt: x.caption || "내 게시물", badge: `♥ ${x.likes.toLocaleString("ko-KR")}` }))}
          second={{ label: createdCount ? `만든 사람들 ${createdCount}` : "만든 사람들", content: created }}
          empty={
            <div className="space-y-3">
              <span className="mx-auto grid size-16 place-items-center rounded-full border-2 border-paper">
                <PlusSquareIcon className="size-8" />
              </span>
              <p className="text-2xl font-bold">첫 게시물을 올려 보세요</p>
              <p className="text-sm text-mist">공개 계정이면 모르는 사람도 보고 좋아요와 DM을 보내요.</p>
              <Link href="/create/post" className="inline-block text-sm font-semibold text-brand underline underline-offset-4">
                사진 올리기
              </Link>
            </div>
          }
        />
      </main>
    </>
  );
}
