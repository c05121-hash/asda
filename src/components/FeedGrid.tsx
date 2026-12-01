"use client";

import { useState } from "react";

type Item = { id: string; image: string; caption: string; title?: string; date?: string };

/** 프로필의 하이라이트 줄과 게시물 그리드. 누르면 크게 본다. */
export default function FeedGrid({ name, posts, highlights }: { name: string; posts: Item[]; highlights: Item[] }) {
  const [open, setOpen] = useState<Item | null>(null);
  return (
    <>
      {highlights.length > 0 && (
        <ul className="mt-6 flex gap-4 overflow-x-auto pb-1" aria-label="스토리 하이라이트">
          {highlights.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => setOpen(h)} className="flex w-16 flex-col items-center gap-1.5">
                <span className="rounded-full border border-line p-[3px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={h.image} alt="" className="size-14 rounded-full object-cover" />
                </span>
                <span className="w-full truncate text-center text-xs">{h.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 border-t border-line pt-px">
        {posts.length === 0 ? (
          <p className="py-16 text-center text-mist">아직 게시물이 없어요.</p>
        ) : (
          <ul className="grid grid-cols-3 gap-0.5">
            {posts.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => setOpen(p)} className="block aspect-[3/4] w-full overflow-hidden bg-ink-raised" aria-label={p.caption}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.image} alt="" loading="lazy" className="size-full object-cover hover:opacity-90" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {open && (
        <div role="dialog" aria-modal="true" aria-label={`${name}님의 게시물`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" onClick={() => setOpen(null)}>
          <figure className="w-full max-w-md overflow-hidden rounded-2xl bg-ink" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={open.image} alt={open.caption} className="max-h-[70dvh] w-full object-cover" />
            <figcaption className="p-4">
              <p>
                <span className="mr-2 font-semibold">{name}</span>
                {open.caption}
              </p>
              {open.date && <p className="mt-2 text-xs text-mist">{open.date}</p>}
              <button type="button" onClick={() => setOpen(null)} className="mt-4 text-sm text-mist">
                닫기
              </button>
            </figcaption>
          </figure>
        </div>
      )}
    </>
  );
}
