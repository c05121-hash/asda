import { connection } from "next/server";
import { Suspense } from "react";
import { TopBar } from "@/components/AppShell";
import MyStatus, { type PersonRef } from "@/components/MyStatus";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { allCharactersFor } from "@/lib/sim";

export const metadata = { title: "내 상태 · 다락" };

async function Status() {
  await connection();
  const id = await getPlayerId();
  const s = await loadPlayer(id);
  const people: Record<string, PersonRef> = {};
  for (const c of await allCharactersFor(id)) if (s.partners.includes(c.id)) people[c.id] = { name: c.name, imageUrl: c.imageUrl };
  return <MyStatus people={people} />;
}

export default function StatusPage() {
  return (
    <>
      <TopBar title="내 상태" back="/me" />
      <main className="mx-auto w-full max-w-xl pb-16">
        <Suspense fallback={<p className="py-16 text-center text-mist">불러오는 중…</p>}>
          <Status />
        </Suspense>
      </main>
    </>
  );
}
