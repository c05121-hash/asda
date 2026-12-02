import { connection } from "next/server";
import DmInbox, { type InboxPerson } from "@/components/DmInbox";
import { handleOf } from "@/lib/characters";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { findCharacter } from "@/lib/store";

/** 답장 시각이 지났는지 (요청마다 새로 그리는 서버 화면이라 지금 시각을 써도 된다) */
const isDue = (at: number | undefined) => at != null && at <= Date.now();

/** DM 목록 (모바일 /dm 화면과 PC 왼쪽 칸에서 같이 쓴다) */
export default async function Inbox() {
  await connection();
  const playerId = await getPlayerId();
  const s = await loadPlayer(playerId);
  const people: InboxPerson[] = [];
  for (const [id, f] of Object.entries(s.follows)) {
    const c = await findCharacter(id, playerId);
    const waiting = (s.inbox[id] ?? []).filter((m) => !m.ignored && m.text);
    // 답장 시각이 지났는데 대화방을 안 열어 아직 못 받은 답장
    const due = isDue(s.replyPlans?.[id]?.replyAt);
    if (c)
      people.push({
        id,
        name: c.name,
        handle: handleOf(c),
        imageUrl: c.imageUrl,
        status: f.status,
        since: f.since,
        greeting: waiting.at(-1)?.text ?? (due ? "새 메시지" : ""),
        affinity: s.affinity[id] ?? 0,
        unread: waiting.length + (due ? 1 : 0),
        partner: s.partners.includes(id),
      });
  }
  return <DmInbox people={people} />;
}
