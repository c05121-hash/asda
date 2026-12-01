import { notFound } from "next/navigation";
import { Suspense } from "react";
import AdultGate from "@/components/AdultGate";
import DmView from "@/components/DmView";
import { todayKST } from "@/lib/events";
import { getPlayerId, loadPlayer } from "@/lib/player";
import { listStories } from "@/lib/social";
import { findCharacter } from "@/lib/store";

async function Dm({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const playerId = await getPlayerId();
  const c = await findCharacter(id, playerId);
  if (!c) notFound();
  const player = await loadPlayer(playerId);

  // 스토리는 맞팔인 사람 것만 보인다 (모르는 사람 스토리에는 답장할 수 없다)
  const canSee = player.follows[id]?.status === "mutual" || player.partners.includes(id);
  const stories = (canSee ? await listStories(todayKST()) : [])
    .filter((s) => s.characterId === id)
    .map((s) => ({ id: s.id, image: s.image, caption: s.caption, situation: s.situation }));
  // 상대가 먼저 DM을 보낸 경우(선디엠)는 그 DM이 첫 메시지라 기본 인사를 쓰지 않는다
  const greeting = c.origin === "crowd" || !player.memories[id] ? "" : c.greeting;
  // 방마다 따로 화면을 만든다 (다른 방의 상태가 이 방 기록에 섞이지 않게)
  const view = <DmView key={c.id} character={{ id: c.id, name: c.name, greeting, imageUrl: c.imageUrl }} stories={stories} />;
  return c.isAdult ? <AdultGate>{view}</AdultGate> : view;
}

export default function DmChatPage({ params }: PageProps<"/dm/[id]">) {
  return (
    <Suspense fallback={<p className="px-8 py-16 text-mist">대화를 여는 중…</p>}>
      <Dm params={params} />
    </Suspense>
  );
}
