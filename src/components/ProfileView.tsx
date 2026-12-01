"use client";

import Link from "next/link";
import { useState } from "react";
import Avatar from "./Avatar";
import { CloseIcon, GridIcon, PeopleIcon } from "./icons";

export type GridItem = { href: string; image: string; alt: string; badge?: string };
export type HighlightItem = { id: string; title: string; image: string; caption: string };

/** 프로필 머리: 사진, 게시물·팔로워·팔로잉 수, 이름, 소개, 버튼 */
export function ProfileHead({
  name,
  id,
  avatar,
  avatarNode,
  ring,
  stats,
  sub,
  bio,
  note,
  actions,
  listHref,
}: {
  name: string;
  id: string;
  avatar: string | null;
  /** 사진 자리를 통째로 바꿀 때 (스토리 테두리 등) */
  avatarNode?: React.ReactNode;
  ring?: boolean;
  stats: { posts: number; followers: number; following: number };
  sub?: string;
  bio?: React.ReactNode;
  note?: React.ReactNode;
  actions?: React.ReactNode;
  /** 팔로워·팔로잉 목록 주소 (있으면 숫자를 누를 수 있다). ?tab=followers|following 이 붙는다 */
  listHref?: string;
}) {
  const fmt = (n: number) => (n >= 10000 ? `${(n / 10000).toFixed(1).replace(/\.0$/, "")}만` : n.toLocaleString("ko-KR"));
  return (
    <section className="px-4 pt-4 md:px-0 md:pt-8">
      <div className="flex items-center gap-6 md:gap-16">
        {avatarNode ?? (
          <span className={`shrink-0 rounded-full ${ring ? "bg-lamp p-[2.5px]" : ""}`}>
            <span className={`block rounded-full ${ring ? "border-[3px] border-ink" : ""}`}>
              <Avatar name={name} id={id} imageUrl={avatar} size={ring ? 80 : 86} className="md:hidden" />
              <Avatar name={name} id={id} imageUrl={avatar} size={ring ? 144 : 150} className="hidden md:block" />
            </span>
          </span>
        )}
        <dl className="grid flex-1 grid-cols-3 text-center md:max-w-sm md:text-left">
          {(
            [
              ["게시물", stats.posts],
              ["팔로워", stats.followers],
              ["팔로잉", stats.following],
            ] as const
          ).map(([label, n]) => (
            <div key={label} className="relative flex flex-col-reverse md:flex-row md:gap-1.5">
              <dt className="text-sm text-paper md:text-base">{label}</dt>
              <dd className="font-semibold md:text-base">{fmt(n)}</dd>
              {listHref && label !== "게시물" && (
                <Link href={`${listHref}?tab=${label === "팔로워" ? "followers" : "following"}`} className="absolute inset-0" aria-label={`${label} 목록 보기`} />
              )}
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-3 text-sm">
        <p className="font-semibold">{name}</p>
        {sub && <p className="text-mist">{sub}</p>}
        {bio && <div className="mt-0.5 whitespace-pre-wrap">{bio}</div>}
      </div>
      {actions && <div className="mt-4 flex gap-1.5">{actions}</div>}
      {note && <div className="mt-2 text-xs text-mist">{note}</div>}
    </section>
  );
}

export const grayButton = "grid h-8 flex-1 place-items-center rounded-lg bg-ink-raised px-4 text-sm font-semibold hover:bg-line";
export const primaryButton = "grid h-8 flex-1 place-items-center rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:opacity-90";

/** 하이라이트 동그라미 줄 + 누르면 크게 */
export function Highlights({ items, leading }: { items: HighlightItem[]; leading?: React.ReactNode }) {
  const [open, setOpen] = useState<HighlightItem | null>(null);
  if (items.length === 0 && !leading) return null;
  return (
    <>
      <ul className="no-scrollbar mt-5 flex gap-4 overflow-x-auto px-4 pb-1 md:px-0" aria-label="스토리 하이라이트">
        {leading}
        {items.map((h) => (
          <li key={h.id}>
            <button type="button" onClick={() => setOpen(h)} className="flex w-[66px] flex-col items-center gap-1">
              <span className="rounded-full border border-line p-[3px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={h.image} alt="" className="size-14 rounded-full object-cover" />
              </span>
              <span className="w-full truncate text-center text-xs">{h.title}</span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <div role="dialog" aria-modal="true" aria-label={open.title} className="fixed inset-0 z-50 flex items-center justify-center bg-black" onClick={() => setOpen(null)}>
          <figure className="relative h-full w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={open.image} alt={open.caption} className="h-full w-full object-cover" />
            <figcaption className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 px-4 pt-[calc(env(safe-area-inset-top)+16px)] pb-8 text-white">
              <span className="text-sm font-semibold">{open.title}</span>
              <button type="button" onClick={() => setOpen(null)} aria-label="닫기">
                <CloseIcon className="size-6" />
              </button>
            </figcaption>
            {open.caption && <p className="absolute inset-x-0 bottom-16 mx-auto w-fit max-w-[85%] rounded-lg bg-black/55 px-3 py-1.5 text-center text-white">{open.caption}</p>}
          </figure>
        </div>
      )}
    </>
  );
}

/** 게시물 / 두 번째 탭 + 3열 그리드 */
export function ProfileTabs({ grid, second, empty }: { grid: GridItem[]; second?: { label: string; content: React.ReactNode }; empty: React.ReactNode }) {
  const [tab, setTab] = useState<"grid" | "second">("grid");
  return (
    <div className="mt-4 border-t border-line">
      <div role="tablist" className="flex justify-center md:gap-14">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "grid"}
          aria-label="게시물"
          onClick={() => setTab("grid")}
          className={`flex h-11 flex-1 items-center justify-center gap-1.5 border-t md:flex-none md:text-xs md:font-semibold ${tab === "grid" ? "-mt-px border-paper" : "border-transparent text-mist"}`}
        >
          <GridIcon className="size-6 md:size-3.5" />
          <span className="hidden md:inline">게시물</span>
        </button>
        {second && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "second"}
            aria-label={second.label}
            onClick={() => setTab("second")}
            className={`flex h-11 flex-1 items-center justify-center gap-1.5 border-t md:flex-none md:text-xs md:font-semibold ${tab === "second" ? "-mt-px border-paper" : "border-transparent text-mist"}`}
          >
            <PeopleIcon className="size-6 md:size-3.5" />
            <span className="hidden md:inline">{second.label}</span>
          </button>
        )}
      </div>
      {tab === "grid" ? (
        grid.length === 0 ? (
          <div className="py-14 text-center">{empty}</div>
        ) : (
          <ul className="grid grid-cols-3 gap-0.5 md:gap-1">
            {grid.map((g) => (
              <li key={g.href}>
                <Link href={g.href} className="relative block bg-ink-raised" aria-label={g.alt}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.image} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover hover:opacity-90" />
                  {g.badge && <span className="absolute right-1.5 bottom-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white">{g.badge}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : (
        second?.content
      )}
    </div>
  );
}
