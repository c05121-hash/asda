import { connection } from "next/server";
import { Suspense } from "react";
import { TopBar } from "@/components/AppShell";
import PhotoStudio from "@/components/PhotoStudio";
import { handleOf } from "@/lib/characters";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { allCharactersFor } from "@/lib/sim";

export const metadata = { title: "사진 만들기 · 다락" };

async function Studio() {
  await connection();
  const playerId = await getPlayerId();
  const s = await loadPlayer(playerId);
  // 내가 만든 캐릭터 + 맞팔인 사람(연인 포함)
  const chars = (await allCharactersFor(playerId)).filter((c) => c.creatorId === playerId || s.follows[c.id]?.status === "mutual" || s.partners.includes(c.id));
  return <PhotoStudio characters={chars.map((c) => ({ id: c.id, name: c.name, handle: handleOf(c), imageUrl: c.imageUrl }))} />;
}

export default function PhotoStudioPage() {
  return (
    <>
      <TopBar title="사진 만들기" back="/create" />
      <main className="mx-auto w-full max-w-xl px-4 pt-4 pb-16">
        <Suspense fallback={<p className="py-16 text-center text-mist">불러오는 중…</p>}>
          <Studio />
        </Suspense>
      </main>
    </>
  );
}
