"use client";

import Link from "next/link";
import { useState } from "react";
import Avatar from "./Avatar";
import { agoLabel, profileHref } from "./PostCard";
import { usePlayer } from "./PlayerProvider";

type C = { id: string; by: string; text: string; at: number };
type Who = { name: string; handle: string; imageUrl: string | null };

/** 게시물 댓글 목록과 입력창. 캐릭터가 답글을 달 수도, 무시할 수도 있다. */
export default function Comments({ postKey, initial, people, now }: { postKey: string; initial: C[]; people: Record<string, Who>; now: number }) {
  const { player, refresh } = usePlayer();
  const [list, setList] = useState<C[]>(initial);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const me: Who = { name: player?.profile?.nickname ?? "나", handle: player?.profile?.nickname ?? "나", imageUrl: player?.avatarUrl ?? null };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/posts/comment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: postKey, text }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "댓글을 달지 못했어요.");
    setList(data.comments);
    setText("");
    refresh();
  }

  return (
    <section aria-label="댓글" className="px-3 md:px-0">
      <ul className="space-y-4 py-4">
        {list.map((c) => {
          const who = c.by === "me" ? me : (people[c.by] ?? { name: "?", handle: "?", imageUrl: null });
          return (
            <li key={c.id} className="flex gap-3">
              <Link href={profileHref(c.by)} className="shrink-0">
                <Avatar name={who.name} id={c.by} imageUrl={who.imageUrl} size={32} />
              </Link>
              <p className="min-w-0 flex-1 text-sm">
                <Link href={profileHref(c.by)} className="mr-1.5 font-semibold">
                  {who.handle}
                </Link>
                {c.text}
                <span className="mt-0.5 block text-xs text-mist">{agoLabel(c.at, now)}</span>
              </p>
            </li>
          );
        })}
        {list.length === 0 && <li className="py-6 text-center text-sm text-mist">첫 댓글을 남겨 보세요.</li>}
      </ul>
      <form onSubmit={submit} className="flex items-center gap-3 border-t border-line py-3">
        <Avatar name={me.name} id="me" imageUrl={me.imageUrl} size={32} />
        <label htmlFor="comment" className="sr-only">
          댓글
        </label>
        <input
          id="comment"
          value={text}
          maxLength={300}
          onChange={(e) => setText(e.target.value)}
          placeholder="댓글 달기…"
          className="min-w-0 flex-1 bg-transparent text-sm placeholder:text-mist focus:outline-none"
        />
        <button type="submit" disabled={!text.trim() || busy} className="text-sm font-semibold text-lamp-ink disabled:opacity-40">
          {busy ? "게시 중…" : "게시"}
        </button>
      </form>
      {error && <p role="alert" className="pb-3 text-sm text-[#c0392b]">{error}</p>}
    </section>
  );
}
