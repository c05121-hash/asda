import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import AdultGate from "@/components/AdultGate";
import Avatar from "@/components/Avatar";
import FeedGrid from "@/components/FeedGrid";
import FollowButton from "@/components/FollowButton";
import IdealCard from "@/components/IdealCard";
import { idealOf } from "@/lib/characters";
import { loadPlayer } from "@/lib/player";
import { compatFor } from "@/lib/sim";
import Stories from "@/components/Stories";
import { getPlayerId } from "@/lib/player";
import { getFeed } from "@/lib/social";
import { findCharacter } from "@/lib/store";

// 팔로워 수는 아직 실제 데이터가 없어 캐릭터마다 고정된 그럴듯한 숫자를 쓴다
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
  const compat = me.profile ? compatFor(c, me) : null;

  const body = (
    <article className="mx-auto w-full max-w-2xl px-4 pt-6 pb-16 sm:px-8 md:pt-12">
      <div className="flex items-center justify-between">
        <Link href="/" className="text-sm text-mist hover:text-paper">
          탐색
        </Link>
        {mine && (
          <Link href={`/characters/${c.id}/edit`} className="text-sm text-mist hover:text-paper">
            수정하기
          </Link>
        )}
      </div>

      <div className="mt-6 flex items-center gap-6">
        <Avatar name={c.name} id={c.id} imageUrl={c.imageUrl} size={88} />
        <dl className="grid flex-1 grid-cols-3 text-center">
          <div className="flex flex-col-reverse">
            <dt className="text-xs text-mist">게시물</dt>
            <dd className="text-lg font-semibold">{feed.posts.length}</dd>
          </div>
          <div className="flex flex-col-reverse">
            <dt className="text-xs text-mist">팔로워</dt>
            <dd className="text-lg font-semibold">{fakeCount(c.id, 800).toLocaleString("ko-KR")}</dd>
          </div>
          <div className="flex flex-col-reverse">
            <dt className="text-xs text-mist">팔로잉</dt>
            <dd className="text-lg font-semibold">{fakeCount(c.id + "f", 150)}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-4">
        <h1 className="font-semibold">{c.name}</h1>
        <p className="text-sm text-mist">{[c.gender, c.age && `${c.age}세`, c.job].filter(Boolean).join(" · ")}</p>
        <p className="mt-2 whitespace-pre-wrap">{c.tagline}</p>
        {c.hobbies && c.hobbies.length > 0 && <p className="mt-1 text-sm text-mist">{c.hobbies.join(" · ")}</p>}
      </div>

      <div className="mt-5">
        <FollowButton id={c.id} hint={c.unlock?.hint} />
      </div>

      <IdealCard name={c.name} ideal={idealOf(c)} compat={compat} />

      <div className="mt-6">
        <Stories only={c.id} />
      </div>

      <FeedGrid name={c.name} posts={feed.posts} highlights={feed.highlights} />
    </article>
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
