import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import ExploreSearch, { type Account } from "@/components/ExploreSearch";
import { handleOf } from "@/lib/characters";
import { exploreFeed } from "@/lib/feedData";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { allCharactersFor } from "@/lib/sim";

export const metadata = { title: "탐색 · 다락" };

async function Explore() {
  await connection();
  const id = await getPlayerId();
  const s = await loadPlayer(id);
  const chars = await allCharactersFor(id);
  const accounts: Account[] = chars.map((c) => ({ id: c.id, handle: handleOf(c), name: c.name, sub: c.job ?? c.tagline, imageUrl: c.imageUrl, tags: c.tags }));
  const items = await exploreFeed(id, s);
  return (
    <ExploreSearch accounts={accounts}>
      {items.length === 0 ? (
        <p className="py-16 text-center text-mist">아직 올라온 게시물이 없어요.</p>
      ) : (
        <ul className="grid grid-flow-dense grid-cols-3 gap-0.5 md:gap-1">
          {items.map((p, i) => {
            const [, postId] = p.key.split("/");
            // 다섯 칸마다 한 칸은 세로로 길게
            const tall = i % 10 === 2 || i % 10 === 5;
            return (
              <li key={p.key} className={tall ? "row-span-2" : ""}>
                <Link href={`/p/${p.authorId}/${postId}`} className="relative block h-full bg-ink-raised" aria-label={`${p.author}님의 게시물`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.image} alt="" loading="lazy" className={`w-full object-cover ${tall ? "h-full min-h-full" : "aspect-square"}`} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </ExploreSearch>
  );
}

export default function ExplorePage() {
  return (
    <main className="mx-auto w-full max-w-[935px] md:px-8">
      <h1 className="sr-only">탐색</h1>
      <Suspense fallback={<p className="py-16 text-center text-mist">불러오는 중…</p>}>
        <Explore />
      </Suspense>
      <p className="py-6 text-center text-xs text-mist">
        여행·숙소·채용·투자는 <Link href="/search" className="font-semibold">누리 검색</Link>에서 찾을 수 있어요.
      </p>
    </main>
  );
}
