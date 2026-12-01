import { connection } from "next/server";
import { Suspense } from "react";
import DmInbox, { type InboxPerson } from "@/components/DmInbox";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { findCharacter } from "@/lib/store";

async function Inbox() {
  await connection();
  const playerId = await getPlayerId();
  const s = await loadPlayer(playerId);
  const people: InboxPerson[] = [];
  for (const [id, f] of Object.entries(s.follows)) {
    const c = await findCharacter(id, playerId);
    const waiting = s.inbox[id] ?? [];
    if (c)
      people.push({
        id,
        name: c.name,
        imageUrl: c.imageUrl,
        status: f.status,
        since: f.since,
        greeting: waiting.at(-1)?.text ?? c.greeting,
        affinity: s.affinity[id] ?? 0,
        unread: waiting.length,
        partner: s.partners.includes(id),
      });
  }
  return <DmInbox people={people} />;
}

export default function DmPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pt-8 pb-10 sm:px-8 md:pt-14">
      <h1 className="px-1 text-2xl font-semibold">메시지</h1>
      <Suspense fallback={<p className="mt-8 px-1 text-mist">불러오는 중…</p>}>
        <Inbox />
      </Suspense>
    </main>
  );
}
