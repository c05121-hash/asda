import { connection } from "next/server";
import DmInbox, { type InboxPerson } from "@/components/DmInbox";
import { handleOf } from "@/lib/characters";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { findCharacter } from "@/lib/store";

/** DM 목록 (모바일 /dm 화면과 PC 왼쪽 칸에서 같이 쓴다) */
export default async function Inbox() {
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
        handle: handleOf(c),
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
