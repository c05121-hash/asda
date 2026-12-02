import Link from "next/link";
import { Suspense } from "react";
import MeView from "@/components/MeView";
import { nowMs } from "@/lib/events";
import { getPlayerId } from "@/lib/player";
import { listCharactersBy } from "@/lib/store";

export const metadata = { title: "내 프로필 · 다락" };

/** 내가 만든 캐릭터와 이벤트에서 만난 히로인 (그리드) */
async function Created() {
  const list = await listCharactersBy(await getPlayerId());
  const grid =
    list.length === 0 ? (
      <div className="px-6 py-14 text-center">
        <p className="text-2xl font-bold">아직 만든 사람이 없어요</p>
        <p className="mt-2 text-sm text-mist">이벤트에서 만난 히로인이나 직접 만든 캐릭터가 여기 모여요.</p>
        <Link href="/create/character" className="mt-3 inline-block text-sm font-semibold text-brand underline underline-offset-4">
          캐릭터 만들기
        </Link>
      </div>
    ) : (
      <ul className="grid grid-cols-3 gap-0.5 md:gap-1">
        {list.map((c) => (
          <li key={c.id}>
            <Link href={`/characters/${c.id}`} className="relative block bg-ink-raised" aria-label={c.name}>
              {c.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.imageUrl} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover hover:opacity-90" />
              ) : (
                <span className="grid aspect-[3/4] w-full place-items-center text-3xl font-semibold text-mist">{c.name.slice(0, 1)}</span>
              )}
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 px-2 pt-6 pb-1.5 text-xs font-semibold text-white">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    );
  return <MeView created={grid} createdCount={list.length} now={nowMs()} />;
}

export default function MePage() {
  return (
    <Suspense fallback={<p className="px-4 py-16 text-center text-mist">불러오는 중…</p>}>
      <Created />
    </Suspense>
  );
}
