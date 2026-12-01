"use client";

import Link from "next/link";
import { useState } from "react";
import Avatar from "./Avatar";
import { agoLabel, profileHref } from "./PostCard";
import { usePlayer } from "./PlayerProvider";

type C = { id: string; by: string; text: string; at: number };
type Who = { name: string; handle: string; imageUrl: string | null };

/** 게시물 댓글 목록과 입력창. 캐릭터가 답글을 달 수도, 무시할 수도 있다. */
export default function Comments({ postKey, initial, people, now, authorId, canComment = true }: { postKey: string; initial: C[]; people: Record<string, Who>; now: number; authorId?: string; canComment?: boolean }) {
  const { player, refresh } = usePlayer();
  const [list, setList] = useState<C[]>(initial);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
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
    // 서버는 내가 단 댓글까지 돌려준다. 팬 댓글(고정)은 그대로 두고 내 댓글만 붙인다
    setList((prev) => [...prev.filter((c) => !data.comments.some((d: C) => d.id === c.id)), ...data.comments].sort((a, b) => a.at - b.at));
    setText("");
    setNote(authorId && authorId !== "me" ? "답글은 시간이 좀 지나서 달릴 수 있어요." : null);
    refresh();
  }

  return (
    <section aria-label="댓글" className="px-3 md:px-0">
      <ul className="space-y-4 py-4">
        {list.map((c) => {
          const crowd = c.by.startsWith("crowd:") ? c.by.slice(6) : null;
          const who = c.by === "me" ? me : crowd ? { name: crowd, handle: crowd, imageUrl: null } : (people[c.by] ?? { name: "?", handle: "?", imageUrl: null });
          return (
            <li key={c.id} className={`flex gap-3 ${c.by === authorId && c.by !== "me" ? "pl-10" : ""}`}>
              {crowd ? (
                <span className="shrink-0">
                  <Avatar name={who.name} id={c.by} imageUrl={null} size={32} />
                </span>
              ) : (
                <Link href={profileHref(c.by)} className="shrink-0">
                  <Avatar name={who.name} id={c.by} imageUrl={who.imageUrl} size={32} />
                </Link>
              )}
              <p className="min-w-0 flex-1 text-sm">
                {crowd ? (
                  <span className="mr-1.5 font-semibold">{who.handle}</span>
                ) : (
                  <Link href={profileHref(c.by)} className="mr-1.5 font-semibold">
                    {who.handle}
                  </Link>
                )}
                {c.text}
                <span className="mt-0.5 block text-xs text-mist">{agoLabel(c.at, now)}</span>
              </p>
            </li>
          );
        })}
        {list.length === 0 && <li className="py-6 text-center text-sm text-mist">{canComment ? "첫 댓글을 남겨 보세요." : "아직 댓글이 없어요."}</li>}
      </ul>
      {!canComment ? (
        <p className="border-t border-line py-3 text-center text-sm text-mist">맞팔인 사람의 게시물에만 댓글을 달 수 있어요.</p>
      ) : (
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
      )}
      {note && <p className="pb-3 text-xs text-mist">{note}</p>}
      {error && <p role="alert" className="pb-3 text-sm text-[#c0392b]">{error}</p>}
    </section>
  );
}
