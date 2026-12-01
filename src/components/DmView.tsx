"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { readDm, writeDm, type DmMessage } from "@/lib/chatIndex";
import Avatar from "./Avatar";
import { affinityLabel, usePlayer } from "./PlayerProvider";

type Props = {
  character: { id: string; name: string; greeting: string; imageUrl: string | null };
  /** 답장하려는 스토리 (?story=id) */
  stories: { id: string; image: string; caption: string; situation: string }[];
};

type Photo = { kind: string; scene: string };
const MAX_LEN = 2000;
const PHOTO_LABEL: Record<string, string> = { selfie: "셀카", ootd_top: "OOTD", ootd_full: "전신 사진", daily: "사진" };

export default function DmView({ character, stories }: Props) {
  const { player, refresh } = usePlayer();
  const router = useRouter();
  const params = useSearchParams();
  const replyTo = stories.find((s) => s.id === params.get("story")) ?? null;

  const [messages, setMessages] = useState<DmMessage[]>([]);
  const [draft, setDraft] = useState<string[]>([]); // 스트리밍 중인 답장 (빈 줄마다 말풍선 하나)
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false); // 첫 글자 오기 전 "입력 중"
  const [pendingPhoto, setPendingPhoto] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const affinity = player?.affinity[character.id] ?? 0;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- DM 기록은 브라우저(localStorage)에 있다
    setMessages(readDm(character.id));
    setLoaded(true);
  }, [character.id]);

  useEffect(() => {
    if (loaded) writeDm(character.id, messages);
  }, [messages, loaded, character.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, draft, waiting, pendingPhoto]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  async function sendPhoto(photo: Photo, story: boolean, caption: string) {
    setPendingPhoto(PHOTO_LABEL[photo.kind] ?? "사진");
    try {
      const res = await fetch("/api/photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ characterId: character.id, ...photo, story, caption }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setMessages((m) => [...m, { role: "model", content: "", image: data.url, at: Date.now() }]);
        if (story) setToast(`${character.name}님이 스토리에도 올렸어요`);
      }
    } finally {
      setPendingPhoto(null);
    }
  }

  async function send(history: DmMessage[], storyContext?: string) {
    setError(null);
    setBusy(true);
    setWaiting(true);
    setDraft([]);
    let raw = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          characterId: character.id,
          story: storyContext,
          messages: history.map(({ role, content, image }) => ({ role, content, image })),
        }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "메시지를 보내지 못했어요.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let done: { text: string; affinityDelta: number; photo: Photo | null; story: boolean } | null = null;
      while (true) {
        const { value, done: end } = await reader.read();
        if (end) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const l of lines) {
          if (!l.trim()) continue;
          const ev = JSON.parse(l);
          if (ev.d) {
            raw += ev.d;
            setWaiting(false);
            setDraft(raw.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean));
          } else if (ev.done) done = ev;
        }
      }
      const text = done?.text ?? raw;
      const bubbles = text.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
      if (bubbles.length === 0 && !done?.photo) throw new Error("답장이 오지 않았어요. 다시 보내 볼까요?");
      const now = Date.now();
      setMessages([...history, ...bubbles.map((b, i) => ({ role: "model" as const, content: b, at: now + i }))]);
      setDraft([]);
      if (done?.affinityDelta) setToast(`호감도 ${done.affinityDelta > 0 ? "+" : ""}${done.affinityDelta}`);
      refresh();
      if (done?.photo) await sendPhoto(done.photo, done.story, bubbles[bubbles.length - 1] ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "연결이 끊겼어요.");
      setDraft([]);
    } finally {
      setBusy(false);
      setWaiting(false);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    if (replyTo) {
      // 스토리 답장: 스토리 사진을 인용하고, 스토리 내용을 함께 보낸다
      const quoted: DmMessage = { role: "user", content: text, image: replyTo.image, at: Date.now() };
      router.replace(`/dm/${character.id}`);
      send([...messages, quoted], `${replyTo.caption} — ${replyTo.situation}`);
    } else {
      send([...messages, { role: "user", content: text, at: Date.now() }]);
    }
  }

  const all: DmMessage[] = [{ role: "model", content: character.greeting, at: 0 }, ...messages];
  const lastUserIndex = all.findLastIndex((m) => m.role === "user");

  return (
    <div className="flex h-dvh flex-col">
      <header className="border-b border-line bg-ink pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-3 py-2.5">
          <Link href="/dm" className="grid size-10 place-items-center text-paper" aria-label="메시지 목록으로">
            <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-none stroke-current" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
          </Link>
          <Link href={`/characters/${character.id}`} className="flex min-w-0 flex-1 items-center gap-3">
            <Avatar name={character.name} id={character.id} imageUrl={character.imageUrl} size={36} />
            <div className="min-w-0">
              <p className="truncate font-semibold leading-tight">{character.name}</p>
              <p className="text-xs text-mist">
                {affinityLabel(affinity)} · 호감도 {affinity}
              </p>
            </div>
          </Link>
        </div>
        <div className="h-0.5 bg-line" aria-hidden>
          <div className="h-full bg-lamp transition-[width] duration-500" style={{ width: `${affinity}%` }} />
        </div>
      </header>

      <main className="flex-1 overflow-y-auto" aria-live="polite" aria-busy={busy}>
        <div className="mx-auto w-full max-w-2xl px-3 pt-6 pb-4">
          <div className="mb-8 flex flex-col items-center text-center">
            <Avatar name={character.name} id={character.id} imageUrl={character.imageUrl} size={88} />
            <p className="mt-3 text-lg font-semibold">{character.name}</p>
            <Link href={`/characters/${character.id}`} className="mt-3 rounded-lg bg-ink-raised px-4 py-1.5 text-sm">
              프로필 보기
            </Link>
          </div>

          <ol className="space-y-1">
            {all.map((m, i) => {
              const next = all[i + 1];
              const lastOfGroup = !next || next.role !== m.role;
              return (
                <Bubble
                  key={i}
                  m={m}
                  showAvatar={m.role === "model" && lastOfGroup}
                  character={character}
                  spaced={lastOfGroup}
                  seen={m.role === "user" && i === lastUserIndex && i < all.length - 1}
                />
              );
            })}
            {draft.map((t, i) => (
              <Bubble key={`d${i}`} m={{ role: "model", content: t, at: 0 }} showAvatar={i === draft.length - 1} character={character} spaced={false} />
            ))}
            {(waiting || pendingPhoto) && (
              <li className="flex items-end gap-2">
                <Avatar name={character.name} id={character.id} imageUrl={character.imageUrl} size={28} />
                <div className="rounded-3xl bg-ink-raised px-4 py-3 text-sm text-mist">
                  {pendingPhoto ? `${pendingPhoto} 보내는 중…` : <TypingDots />}
                </div>
              </li>
            )}
          </ol>
          {error && (
            <p role="alert" className="mt-4 text-center text-sm text-lamp">
              {error}
            </p>
          )}
          <div ref={endRef} />
        </div>
      </main>

      {toast && (
        <p role="status" className="pointer-events-none fixed inset-x-0 bottom-24 mx-auto w-fit rounded-full bg-paper px-4 py-1.5 text-sm font-medium text-ink">
          {toast}
        </p>
      )}

      <form onSubmit={onSubmit} className="bg-ink pb-[env(safe-area-inset-bottom)]">
        {replyTo && (
          <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 pt-3 text-sm text-mist">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={replyTo.image} alt="" className="h-12 w-9 rounded-md object-cover" />
            <span className="min-w-0 flex-1 truncate">스토리에 답장: {replyTo.caption}</span>
            <button type="button" onClick={() => router.replace(`/dm/${character.id}`)} className="text-mist hover:text-paper">
              취소
            </button>
          </div>
        )}
        <div className="mx-auto flex w-full max-w-2xl items-end gap-2 px-3 py-3">
          <label htmlFor="msg" className="sr-only">
            메시지
          </label>
          <div className="flex min-h-11 flex-1 items-end rounded-3xl border border-line bg-ink-raised pr-1 focus-within:border-mist">
            <textarea
              id="msg"
              value={input}
              onChange={(e) => setInput(e.target.value.slice(0, MAX_LEN))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              rows={1}
              placeholder="메시지 보내기…"
              className="field-sizing-content max-h-36 min-h-11 flex-1 resize-none bg-transparent px-4 py-2.5 leading-relaxed placeholder:text-mist/70 focus:outline-none"
            />
            {input.trim() && (
              <button type="submit" disabled={busy} className="mb-1 h-9 rounded-full px-3 font-semibold text-lamp disabled:opacity-40">
                보내기
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

function TypingDots() {
  return (
    <span className="typing inline-flex gap-1" aria-label="입력 중">
      <i />
      <i />
      <i />
    </span>
  );
}

function Bubble({
  m,
  showAvatar,
  character,
  spaced,
  seen,
}: {
  m: DmMessage;
  showAvatar: boolean;
  character: Props["character"];
  spaced: boolean;
  seen?: boolean;
}) {
  const mine = m.role === "user";
  return (
    <li className={`${spaced ? "mb-3" : ""}`}>
      <div className={`flex items-end gap-2 ${mine ? "justify-end" : ""}`}>
        {!mine && (showAvatar ? <Avatar name={character.name} id={character.id} imageUrl={character.imageUrl} size={28} /> : <span className="w-7 shrink-0" />)}
        <div className={`flex max-w-[75%] flex-col gap-1 ${mine ? "items-end" : "items-start"}`}>
          {m.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={m.image} alt={mine ? "답장한 스토리" : `${character.name}님이 보낸 사진`} className={`rounded-2xl object-cover ${mine ? "w-28 opacity-80" : "w-60"}`} />
          )}
          {m.content && (
            <p
              className={`rounded-3xl px-4 py-2.5 leading-relaxed whitespace-pre-wrap ${
                mine ? "bg-lamp text-ink" : "bg-ink-raised"
              }`}
            >
              {m.content}
            </p>
          )}
        </div>
      </div>
      {seen && <p className="mt-1 pr-1 text-right text-xs text-mist">읽음</p>}
    </li>
  );
}
