"use client";

import Link from "next/link";
import { useState } from "react";
import type { FeedItem } from "@/lib/feedData";
import Avatar from "./Avatar";
import { BookmarkIcon, ChatIcon, HeartIcon, MoreIcon, SendIcon } from "./icons";
import { usePlayer } from "./PlayerProvider";

export function agoLabel(at: number, now: number) {
  const m = Math.max(1, Math.round((now - at) / 60000));
  if (m < 60) return `${m}분`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}시간`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}일`;
  return `${Math.round(d / 7)}주`;
}

export function profileHref(authorId: string) {
  return authorId === "me" ? "/me" : `/characters/${authorId}`;
}

/** 홈 피드·게시물 화면의 게시물 한 개 */
export default function PostCard({ item, now, detail = false, priority = false }: { item: FeedItem; now: number; detail?: boolean; priority?: boolean }) {
  const { refresh } = usePlayer();
  const [liked, setLiked] = useState(item.liked);
  const [likes, setLikes] = useState(item.likes);
  const [saved, setSaved] = useState(item.saved);
  const [pop, setPop] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const mine = item.authorId === "me";

  async function toggleLike(force?: boolean) {
    if (mine) return;
    if (force && liked) {
      setPop(true);
      setTimeout(() => setPop(false), 700);
      return;
    }
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    if (next) {
      setPop(true);
      setTimeout(() => setPop(false), 700);
    }
    const res = await fetch("/api/posts/like", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: item.key }) });
    const data = await res.json().catch(() => ({}));
    if (data.delta) {
      setNote(`${item.author}님 호감도 +${data.delta}`);
      setTimeout(() => setNote(null), 2200);
      refresh();
    }
  }

  async function toggleSave() {
    setSaved((v) => !v);
    await fetch("/api/posts/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: item.key }) });
  }

  const [, postId] = item.key.split("/");
  const href = `/p/${item.authorId}/${postId}`;

  return (
    <article className="border-b border-line pb-4 md:border-0 md:pb-6">
      <header className="flex items-center gap-3 px-3 py-2.5 md:px-0">
        <Link href={profileHref(item.authorId)} className="shrink-0">
          <Avatar name={item.author} id={item.authorId} imageUrl={item.avatar} size={32} />
        </Link>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm">
            <Link href={profileHref(item.authorId)} className="font-semibold">
              {item.handle}
            </Link>
            <span className="text-mist"> · {agoLabel(item.at, now)}</span>
          </p>
          {item.sub && <p className="truncate text-xs text-mist">{item.sub}</p>}
        </div>
        <span className="text-paper" aria-hidden>
          <MoreIcon className="size-5" />
        </span>
      </header>

      <div className="relative bg-ink-raised md:overflow-hidden md:rounded-sm md:border md:border-line" onDoubleClick={() => toggleLike(true)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.image} alt={item.caption || `${item.author}님의 게시물`} loading={priority ? "eager" : "lazy"} className="aspect-[4/5] w-full object-cover" />
        {pop && (
          <span className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
            <HeartIcon className="like-pop size-24 text-white drop-shadow-lg" filled />
          </span>
        )}
      </div>

      <div className="px-3 md:px-0">
        <div className="flex items-center gap-4 py-2.5">
          {!mine && (
            <button type="button" onClick={() => toggleLike()} aria-pressed={liked} aria-label={liked ? "좋아요 취소" : "좋아요"} className="-m-1 p-1">
              <HeartIcon className={`size-[26px] ${liked ? "text-[#e0245e]" : ""}`} filled={liked} />
            </button>
          )}
          <Link href={href} aria-label="댓글" className="-m-1 p-1">
            <ChatIcon className="size-[26px]" />
          </Link>
          {!mine && (
            <Link href={`/dm/${item.authorId}`} aria-label={`${item.author}님에게 메시지`} className="-m-1 p-1">
              <SendIcon className="size-[26px]" />
            </Link>
          )}
          {!mine && (
            <button type="button" onClick={toggleSave} aria-pressed={saved} aria-label={saved ? "저장 취소" : "저장"} className="-m-1 ml-auto p-1">
              <BookmarkIcon className="size-[26px]" filled={saved} />
            </button>
          )}
        </div>
        <p className="text-sm font-semibold">좋아요 {likes.toLocaleString("ko-KR")}개</p>
        {item.caption && (
          <p className={`mt-1 text-sm ${detail ? "" : "line-clamp-2"}`}>
            <Link href={profileHref(item.authorId)} className="mr-1.5 font-semibold">
              {item.handle}
            </Link>
            {item.caption}
          </p>
        )}
        {!detail && item.comments > 0 && (
          <Link href={href} className="mt-1 block text-sm text-mist">
            댓글 {item.comments}개 모두 보기
          </Link>
        )}
        {!detail && (
          <Link href={href} className="mt-1 block text-sm text-mist">
            댓글 달기…
          </Link>
        )}
        {note && (
          <p role="status" className="mt-2 w-fit rounded-full bg-paper px-3 py-1 text-xs font-medium text-ink">
            {note}
          </p>
        )}
      </div>
    </article>
  );
}
