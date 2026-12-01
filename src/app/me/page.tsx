import Link from "next/link";
import { Suspense } from "react";
import CharacterList from "@/components/CharacterList";
import { toSummary } from "@/lib/characters";
import { getCreatorId } from "@/lib/creator";
import { listCharactersBy } from "@/lib/store";

async function Mine() {
  const viewer = await getCreatorId();
  const list = viewer ? (await listCharactersBy(viewer)).map(toSummary) : [];
  return (
    <CharacterList
      items={list}
      empty={
        <div className="border-t border-line pt-10">
          <p className="text-mist">아직 만든 캐릭터가 없어요.</p>
          <Link href="/create" className="mt-5 inline-grid h-12 place-items-center rounded-xl bg-lamp px-6 font-semibold text-ink">
            첫 캐릭터 만들기
          </Link>
        </div>
      }
    />
  );
}

export default function MePage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 pt-10 pb-16 sm:px-8 md:pt-16">
      <h1 className="font-serif text-3xl">내 캐릭터</h1>
      <p className="mt-3 mb-10 text-mist">로그인이 생기기 전까지는 이 브라우저에서 만든 캐릭터만 보여요.</p>
      <Suspense fallback={<p className="text-mist">불러오는 중…</p>}>
        <Mine />
      </Suspense>
    </main>
  );
}
