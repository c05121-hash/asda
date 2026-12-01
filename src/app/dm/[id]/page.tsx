import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import AdultGate from "@/components/AdultGate";
import Avatar from "@/components/Avatar";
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

  // DM은 맞팔인 사이에서만
  const st = player.follows[id]?.status;
  if (st !== "mutual" && st !== "request_in") {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-6 text-center">
        <Avatar name={c.name} id={c.id} imageUrl={c.imageUrl} size={96} className="opacity-70" />
        <p className="mt-6 text-xl font-semibold">{c.name}님과는 아직 맞팔이 아니에요</p>
        <p className="mt-3 text-mist">DM은 서로 팔로우한 사이에서만 보낼 수 있어요. 오늘의 이벤트에서 {c.name}님이 좋아할 만한 행동을 해 보세요.</p>
        {c.unlock?.hint && <p className="mt-3 text-sm text-mist">힌트: {c.unlock.hint}</p>}
        <div className="mt-8 flex gap-3">
          <Link href="/today" className="grid h-12 place-items-center rounded-xl bg-brand px-6 font-semibold text-white">
            오늘의 이벤트
          </Link>
          <Link href={`/characters/${c.id}`} className="grid h-12 place-items-center rounded-xl border border-line px-5">
            프로필
          </Link>
        </div>
      </main>
    );
  }

  const stories = (await listStories(todayKST()))
    .filter((s) => s.characterId === id)
    .map((s) => ({ id: s.id, image: s.image, caption: s.caption, situation: s.situation }));
  // 상대가 먼저 DM을 보낸 경우(선디엠)는 그 DM이 첫 메시지라 기본 인사를 쓰지 않는다
  const greeting = c.origin === "crowd" || !player.memories[id] ? "" : c.greeting;
  const view = <DmView character={{ id: c.id, name: c.name, greeting, imageUrl: c.imageUrl }} stories={stories} />;
  return c.isAdult ? <AdultGate>{view}</AdultGate> : view;
}

export default function DmChatPage({ params }: PageProps<"/dm/[id]">) {
  return (
    <Suspense fallback={<p className="px-8 py-16 text-mist">대화를 여는 중…</p>}>
      <Dm params={params} />
    </Suspense>
  );
}
