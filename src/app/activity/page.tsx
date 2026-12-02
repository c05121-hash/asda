import { connection } from "next/server";
import { Suspense } from "react";
import Activity, { type PersonRef } from "@/components/Activity";
import { TopBar } from "@/components/AppShell";
import { nowMs } from "@/lib/events";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { allCharactersFor } from "@/lib/sim";

export const metadata = { title: "알림 · 다락" };

async function List() {
  await connection();
  const id = await getPlayerId();
  const s = await loadPlayer(id);
  const ids = new Set(s.notifications.map((n) => n.charId).filter(Boolean));
  const people: Record<string, PersonRef> = {};
  for (const c of await allCharactersFor(id)) if (ids.has(c.id)) people[c.id] = { name: c.name, imageUrl: c.imageUrl };
  return <Activity people={people} now={nowMs()} />;
}

export default function ActivityPage() {
  return (
    <>
      <TopBar title="알림" back="/" />
      <main className="mx-auto w-full max-w-xl pb-16">
        <Suspense fallback={<p className="py-16 text-center text-mist">불러오는 중…</p>}>
          <List />
        </Suspense>
      </main>
    </>
  );
}
