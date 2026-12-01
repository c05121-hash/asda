import { connection } from "next/server";
import { Suspense } from "react";
import CharacterList from "@/components/CharacterList";
import { toSummary } from "@/lib/characters";
import { listPublicCharacters } from "@/lib/store";

async function Characters() {
  await connection();
  const list = await listPublicCharacters();
  const fresh = list.filter((c) => c.creatorId !== "system").map(toSummary);
  const builtin = list.filter((c) => c.creatorId === "system").map(toSummary);
  return (
    <>
      {fresh.length > 0 && (
        <section className="mb-14">
          <h2 className="mb-2 text-sm text-mist">새로 공개된 캐릭터</h2>
          <CharacterList items={fresh} />
        </section>
      )}
      <section>
        <h2 className="mb-2 text-sm text-mist">다락의 기본 캐릭터</h2>
        <CharacterList items={builtin} />
      </section>
    </>
  );
}

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 pt-10 pb-16 sm:px-8 md:pt-16">
      <header className="mb-12">
        <p className="font-serif text-lg text-lamp md:hidden">다락</p>
        <h1 className="mt-5 font-serif text-[2.1rem] leading-tight sm:text-5xl md:mt-0">
          오늘 밤엔 누구와
          <br />
          이야기할까요
        </h1>
        <p className="mt-4 max-w-md text-mist">인물을 고르면 그 사람의 세계에서 대화가 시작돼요.</p>
      </header>
      <Suspense fallback={<p className="text-mist">캐릭터를 불러오는 중…</p>}>
        <Characters />
      </Suspense>
    </main>
  );
}
