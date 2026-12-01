import Link from "next/link";
import { Suspense } from "react";
import CharacterList from "@/components/CharacterList";
import MyProfile from "@/components/MyProfile";
import { toSummary } from "@/lib/characters";
import { getPlayerId } from "@/lib/player";
import { listCharactersBy } from "@/lib/store";

async function Mine() {
  const list = (await listCharactersBy(await getPlayerId())).map(toSummary);
  return <CharacterList items={list} empty={<p className="border-t border-line pt-6 text-mist">이벤트에서 만든 히로인이나 직접 만든 캐릭터가 여기 모여요.</p>} />;
}

export default function MePage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-10 pb-16 sm:px-8 md:pt-16">
      <h1 className="font-serif text-3xl">내 정보</h1>
      <p className="mt-3 mb-8 text-mist">로그인이 생기기 전까지는 이 접속 환경(IP)에 저장돼요.</p>
      <MyProfile />

      <section className="mt-16">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-semibold">내가 만든 사람들</h2>
          <Link href="/create" className="text-sm text-lamp">
            새로 만들기
          </Link>
        </div>
        <Suspense fallback={<p className="text-mist">불러오는 중…</p>}>
          <Mine />
        </Suspense>
      </section>
    </main>
  );
}
