import { notFound } from "next/navigation";
import { Suspense } from "react";
import AdultGate from "@/components/AdultGate";
import { TopBar } from "@/components/AppShell";
import FollowButton, { FollowHint } from "@/components/FollowButton";
import { EditIcon } from "@/components/icons";
import { Highlights, ProfileHead, ProfileTabs } from "@/components/ProfileView";
import { StoryAvatar } from "@/components/Stories";
import { handleOf } from "@/lib/characters";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { getFeed } from "@/lib/social";
import { findCharacter } from "@/lib/store";
import Link from "next/link";

// 팔로워 수는 실제 데이터가 없어 캐릭터마다 고정된 그럴듯한 숫자를 쓴다
function fakeCount(id: string, base: number) {
  let h = 0;
  for (const ch of id) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  return base + (h % base);
}

async function Profile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getPlayerId();
  const c = await findCharacter(id, viewer);
  if (!c) notFound();
  const mine = c.creatorId === viewer;
  const feed = await getFeed(c);
  const me = await loadPlayer(viewer);
  const status = me.follows[c.id]?.status;
  const big = c.creatorId === "system";
  const followers = fakeCount(c.id, big ? 2400 : 300) + (status === "mutual" || status === "requested" ? 1 : 0);
  const following = fakeCount(c.id + "f", 180) + (status === "mutual" || status === "follower" || status === "request_in" ? 1 : 0);
  const handle = handleOf(c);

  const body = (
    <>
      <TopBar
        title={handle}
        back="/explore"
        right={
          mine ? (
            <Link href={`/characters/${c.id}/edit`} aria-label="캐릭터 수정" className="grid size-10 place-items-center">
              <EditIcon className="size-6" />
            </Link>
          ) : undefined
        }
      />
      <main className="mx-auto w-full max-w-[935px] pb-10 md:px-8">
        <ProfileHead
          name={c.name}
          id={c.id}
          avatar={c.imageUrl}
          avatarNode={<StoryAvatar id={c.id} name={c.name} imageUrl={c.imageUrl} sizes={[86, 150]} />}
          stats={{ posts: feed.posts.length, followers, following }}
          sub={[c.age && `${c.age}세`, c.job].filter(Boolean).join(" · ")}
          bio={
            <>
              {c.tagline}
              {c.hobbies && c.hobbies.length > 0 && <span className="block text-mist">{c.hobbies.map((h) => `#${h.replace(/\s+/g, "")}`).join(" ")}</span>}
            </>
          }
          actions={<FollowButton id={c.id} />}
          note={<FollowHint id={c.id} hint={c.unlock?.hint} />}
        />
        <Highlights items={feed.highlights} />
        <ProfileTabs
          grid={feed.posts.map((p) => ({ href: `/p/${c.id}/${p.id}`, image: p.image, alt: p.caption || `${c.name}님의 게시물` }))}
          empty={<p className="text-mist">아직 게시물이 없어요.</p>}
        />
      </main>
    </>
  );
  return c.isAdult ? <AdultGate>{body}</AdultGate> : body;
}

export default function CharacterPage({ params }: PageProps<"/characters/[id]">) {
  return (
    <Suspense fallback={<p className="px-8 py-16 text-mist">불러오는 중…</p>}>
      <Profile params={params} />
    </Suspense>
  );
}
