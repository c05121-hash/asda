import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import AdultGate from "@/components/AdultGate";
import Avatar from "@/components/Avatar";
import { getCreatorId } from "@/lib/creator";
import { findCharacter } from "@/lib/store";

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getCreatorId();
  const c = await findCharacter(id, viewer);
  if (!c) notFound();
  const mine = viewer !== null && c.creatorId === viewer;

  const body = (
    <article className="mx-auto w-full max-w-2xl px-5 pt-10 pb-16 sm:px-8 md:pt-16">
      <Link href="/" className="text-sm text-mist hover:text-paper">
        탐색으로
      </Link>
      <div className="mt-8 flex flex-col gap-6 sm:flex-row sm:items-end">
        {c.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- 512px WebP
          <img src={c.imageUrl} alt={`${c.name} 프로필 이미지`} width={512} height={512} className="aspect-square w-full rounded-2xl object-cover sm:w-56" />
        ) : (
          <Avatar name={c.name} id={c.id} size={96} />
        )}
        <div className="min-w-0">
          <h1 className="font-serif text-4xl">{c.name}</h1>
          <p className="mt-2 text-paper/85">{c.tagline}</p>
        </div>
      </div>
      <p className="mt-4 text-sm text-mist">
        {[c.isAdult ? "19세 이상" : null, c.visibility === "private" ? "비공개" : null, ...c.tags].filter(Boolean).join(", ")}
      </p>

      {c.description && <p className="mt-8 whitespace-pre-wrap leading-relaxed">{c.description}</p>}

      <blockquote className="mt-10 border-l-2 border-lamp pl-5 font-serif text-lg leading-[1.85] whitespace-pre-wrap">
        {c.greeting}
      </blockquote>

      <div className="mt-10 flex flex-wrap gap-3">
        <Link href={`/chat/${c.id}`} className="grid h-12 place-items-center rounded-xl bg-lamp px-6 font-semibold text-ink">
          대화 시작하기
        </Link>
        {mine && (
          <Link href={`/characters/${c.id}/edit`} className="grid h-12 place-items-center rounded-xl border border-line px-5">
            수정하기
          </Link>
        )}
      </div>
    </article>
  );
  return c.isAdult ? <AdultGate>{body}</AdultGate> : body;
}

export default function CharacterPage({ params }: PageProps<"/characters/[id]">) {
  return (
    <Suspense fallback={<p className="px-8 py-16 text-mist">불러오는 중…</p>}>
      <Detail params={params} />
    </Suspense>
  );
}
