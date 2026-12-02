import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import Link from "next/link";
import { TopBar } from "@/components/AppShell";
import Avatar from "@/components/Avatar";
import Comments from "@/components/Comments";
import PostCard from "@/components/PostCard";
import { handleOf } from "@/lib/characters";
import { nowMs } from "@/lib/events";
import { commentsOfCharacterPost, findPost } from "@/lib/feedData";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { allCharactersFor } from "@/lib/sim";

async function Post({ params }: { params: Promise<{ author: string; post: string }> }) {
  await connection();
  const { author, post } = await params;
  const id = await getPlayerId();
  const s = await loadPlayer(id);
  const key = `${author}/${post}`;
  const item = await findPost(id, s, key);
  if (!item) notFound();
  const chars = await allCharactersFor(id);
  const people = Object.fromEntries(chars.map((c) => [c.id, { name: c.name, handle: handleOf(c), imageUrl: c.imageUrl }]));
  // 캐릭터 게시물은 팬·지인 댓글까지, 내 게시물은 받은 댓글
  const authorChar = chars.find((c) => c.id === item.authorId);
  // 내 게시물: 좋아요 누른 사람 목록 (아는 사람 + 그 외 인원)
  const mine = item.authorId === "me" ? s.posts.find((p) => p.id === post) : undefined;
  const likers = mine ? { list: mine.likedBy.map((cid) => chars.find((c) => c.id === cid)).filter((c): c is NonNullable<typeof c> => !!c), others: Math.max(0, mine.likes - mine.likedBy.length) } : null;
  const initial = authorChar ? await commentsOfCharacterPost(authorChar, key, item.at, s, { image: item.image, caption: item.caption }) : (s.comments[key] ?? []);
  return (
    <>
      <PostCard item={item} now={nowMs()} detail priority />
      {likers && (
        <details className="mx-3 mb-2 rounded-xl border border-line px-4 py-3 md:mx-0">
          <summary className="cursor-pointer text-sm font-semibold">좋아요 누른 사람 {item.likes.toLocaleString("ko-KR")}명</summary>
          <ul className="mt-3 space-y-3">
            {likers.list.map((c) => (
              <li key={c.id}>
                <Link href={`/characters/${c.id}`} className="flex items-center gap-3">
                  <Avatar name={c.name} id={c.id} imageUrl={c.imageUrl} size={36} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{handleOf(c)}</span>
                    <span className="block truncate text-xs text-mist">{c.name}</span>
                  </span>
                </Link>
              </li>
            ))}
            {likers.others > 0 && <li className="text-sm text-mist">그 외 {likers.others.toLocaleString("ko-KR")}명</li>}
            {likers.list.length === 0 && likers.others === 0 && <li className="text-sm text-mist">아직 없어요.</li>}
          </ul>
        </details>
      )}
      <Comments postKey={key} initial={initial} people={people} now={nowMs()} authorId={item.authorId} canComment={item.authorId === "me" || s.follows[item.authorId]?.status === "mutual" || s.partners.includes(item.authorId)} />
    </>
  );
}

export default function PostPage({ params }: { params: Promise<{ author: string; post: string }> }) {
  return (
    <main className="mx-auto w-full max-w-[470px] md:pt-4">
      <TopBar title="게시물" back="/" />
      <Suspense fallback={<p className="py-16 text-center text-mist">불러오는 중…</p>}>
        <Post params={params} />
      </Suspense>
    </main>
  );
}
