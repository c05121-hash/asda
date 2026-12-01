import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { TopBar } from "@/components/AppShell";
import Comments from "@/components/Comments";
import PostCard from "@/components/PostCard";
import { handleOf } from "@/lib/characters";
import { nowMs } from "@/lib/events";
import { findPost } from "@/lib/feedData";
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
  const people = Object.fromEntries((await allCharactersFor(id)).map((c) => [c.id, { name: c.name, handle: handleOf(c), imageUrl: c.imageUrl }]));
  return (
    <>
      <PostCard item={item} now={nowMs()} detail priority />
      <Comments postKey={key} initial={s.comments[key] ?? []} people={people} now={nowMs()} />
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
