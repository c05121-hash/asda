import { connection } from "next/server";
import { Suspense } from "react";
import CharacterList from "@/components/CharacterList";
import Stories from "@/components/Stories";
import { toSummary } from "@/lib/characters";
import { listPublicCharacters } from "@/lib/store";

async function People() {
  await connection();
  const list = await listPublicCharacters();
  const builtin = list.filter((c) => c.creatorId === "system").map(toSummary);
  const others = list.filter((c) => c.creatorId !== "system").map(toSummary);
  return (
    <>
      <section>
        <h2 className="mb-1 text-sm text-mist">이 동네 사람들</h2>
        <CharacterList items={builtin} />
      </section>
      {others.length > 0 && (
        <section className="mt-14">
          <h2 className="mb-1 text-sm text-mist">다른 플레이어가 만난 사람들</h2>
          <CharacterList items={others} />
        </section>
      )}
    </>
  );
}

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 pt-8 pb-16 sm:px-8 md:pt-14">
      <header className="mb-8">
        <p className="font-serif text-lg text-lamp md:hidden">다락</p>
        <h1 className="mt-4 font-serif text-[2rem] leading-tight sm:text-5xl md:mt-0">
          오늘 이 도시에서
          <br />
          누구를 마주칠까요
        </h1>
        <p className="mt-3 max-w-md text-mist">만난 적 있는 사람만 팔로우할 수 있고, 서로 팔로우하면 DM이 열려요.</p>
      </header>
      <div className="mb-10">
        <Stories />
      </div>
      <Suspense fallback={<p className="text-mist">불러오는 중…</p>}>
        <People />
      </Suspense>
    </main>
  );
}
