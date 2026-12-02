"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Avatar from "./Avatar";

type Msg = { id: string; by: string; text: string; at: number };
type Member = { id: string; nick: string; avatar: string | null };
type Room = { id: string; title: string; topic: string; emoji: string; count: number; members: Member[] };

/** 오픈채팅방: 익명 닉네임으로 대화. 멤버들의 말은 실시간으로 도착한다 */
export default function OpenChatRoom({ roomId }: { roomId: string }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [nick, setNick] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const [joined, setJoined] = useState<boolean | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [dmBusy, setDmBusy] = useState(false);
  const router = useRouter();
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const d = await fetch(`/api/openchat/${roomId}`, { cache: "no-store" })
      .then((r) => r.json())
      .catch(() => null);
    if (!d || d.error) return setError(d?.error ?? "방에 들어가지 못했어요.");
    setRoom(d.room);
    setJoined(d.joined);
    if (d.joined) {
      setNick(d.nick);
      setMsgs(d.messages);
    }
  }, [roomId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 방에 들어갈 때 한 번
    load();
    // 실시간: 서버에서 새 말이 저장되면 바로 다시 받는다 (끊김 대비 10초 확인)
    window.addEventListener("darak:live", load);
    const t = setInterval(load, 10_000);
    return () => {
      window.removeEventListener("darak:live", load);
      clearInterval(t);
    };
  }, [load]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    setMsgs((m) => [...m, { id: `tmp${Date.now()}`, by: "me", text: t, at: Date.now() }]);
    const res = await fetch(`/api/openchat/${roomId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setError(d.error ?? "보내지 못했어요.");
    setMsgs(d.messages);
  }

  const who = (id: string) => room?.members.find((m) => m.id === id);

  async function join() {
    await fetch(`/api/openchat/${roomId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ join: true }) });
    await load();
  }

  /** 1:1 채팅: 이 멤버와 DM을 시작한다 (DM에서 인스타 맞팔을 할 수 있다) */
  async function dm(memberId: string) {
    setDmBusy(true);
    const res = await fetch(`/api/openchat/${roomId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dm: memberId }) });
    const d = await res.json().catch(() => ({}));
    setDmBusy(false);
    if (!res.ok) return setError(d.error ?? "1:1 채팅을 걸지 못했어요.");
    router.push(`/dm/${d.charId}`);
  }

  if (room && joined === false) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 pt-10 pb-16 text-center">
        <span className="mx-auto grid size-20 place-items-center rounded-3xl bg-ink-raised text-4xl" aria-hidden>
          {room.emoji}
        </span>
        <h1 className="mt-4 text-xl font-bold">{room.title}</h1>
        <p className="mt-1 text-sm text-mist">{room.topic}</p>
        <p className="mt-3 text-sm">👤 {room.count}/10명</p>
        <ul className="mt-4 flex flex-wrap justify-center gap-2">
          {room.members.map((m) => (
            <li key={m.id} className="flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs">
              <Avatar name={m.nick} id={m.id} imageUrl={m.avatar} size={20} />
              {m.nick}
            </li>
          ))}
        </ul>
        <button type="button" onClick={join} className="mt-8 h-12 w-full rounded-xl bg-brand font-semibold text-white">
          익명으로 참가하기
        </button>
        <Link href="/openchat" className="mt-3 block text-sm text-mist">
          목록으로
        </Link>
      </div>
    );
  }
  if (error && !room) return <p className="px-6 py-16 text-center text-sm text-mist">{error}</p>;

  return (
    <div className="flex h-dvh flex-col">
      <header className="border-b border-line bg-ink pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-3 py-2.5">
          <Link href="/openchat" className="grid size-10 place-items-center" aria-label="오픈채팅 목록으로">
            <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-none stroke-current" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 4.5 7.5 12l7.5 7.5" />
            </svg>
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">
              {room?.emoji} {room?.title ?? "오픈채팅"}
            </p>
            <p className="text-xs text-mist">
              {room ? `${room.count}명 · 나는 '${nick}'` : "들어가는 중…"}
            </p>
          </div>
          <button type="button" onClick={() => setShowMembers((v) => !v)} className="rounded-lg px-3 py-1.5 text-sm text-mist" aria-expanded={showMembers}>
            멤버
          </button>
        </div>
        {showMembers && room && (
          <ul className="mx-auto flex w-full max-w-2xl flex-wrap gap-3 px-4 pb-3">
            {room.members.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => setPicked(m.id)} className="flex items-center gap-1.5 text-sm">
                  <Avatar name={m.nick} id={m.id} imageUrl={m.avatar} size={24} />
                  {m.nick}
                </button>
              </li>
            ))}
            <li className="text-sm text-mist">+ 나 ({nick})</li>
          </ul>
        )}
      </header>

      <main className="flex-1 overflow-y-auto" aria-live="polite">
        <ol className="mx-auto w-full max-w-2xl space-y-2 px-3 py-4">
          {msgs.map((m, i) => {
            const mine = m.by === "me";
            const member = who(m.by);
            const prev = msgs[i - 1];
            const showName = !mine && prev?.by !== m.by;
            return (
              <li key={m.id} className={`flex items-end gap-2 ${mine ? "justify-end" : ""}`}>
                {!mine && (showName ? (
                  <button type="button" onClick={() => setPicked(m.by)} aria-label={`${member?.nick ?? "?"} 프로필`} className="shrink-0">
                    <Avatar name={member?.nick ?? "?"} id={m.by} imageUrl={member?.avatar ?? null} size={32} />
                  </button>
                ) : <span className="w-8 shrink-0" />)}
                <div className={`flex max-w-[75%] flex-col ${mine ? "items-end" : "items-start"}`}>
                  {showName && <span className="mb-0.5 text-xs text-mist">{member?.nick ?? "알 수 없음"}</span>}
                  <p className={`rounded-[18px] px-3.5 py-2 text-[15px] leading-snug whitespace-pre-wrap ${mine ? "bg-brand text-white" : "bg-ink-raised"}`}>{m.text}</p>
                </div>
              </li>
            );
          })}
          {msgs.length === 0 && <li className="py-16 text-center text-sm text-mist">조용하네요. 먼저 말을 걸어 보세요.</li>}
        </ol>
        <div ref={end} />
      </main>

      {picked && who(picked) && (
        <div role="dialog" aria-label="멤버 프로필" className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-2xl rounded-t-3xl border border-line bg-ink p-5 pb-[calc(env(safe-area-inset-bottom)+20px)] shadow-xl">
          <div className="flex items-center gap-3">
            <Avatar name={who(picked)!.nick} id={picked} imageUrl={who(picked)!.avatar} size={56} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{who(picked)!.nick}</p>
              <p className="text-xs text-mist">오픈채팅 멤버 · 익명</p>
            </div>
            <button type="button" onClick={() => setPicked(null)} aria-label="닫기" className="text-2xl text-mist">
              ×
            </button>
          </div>
          <button type="button" onClick={() => dm(picked)} disabled={dmBusy} className="mt-4 h-12 w-full rounded-xl bg-brand font-semibold text-white disabled:opacity-50">
            {dmBusy ? "1:1 채팅 여는 중…" : "1:1 채팅하기"}
          </button>
          <p className="mt-2 text-center text-xs text-mist">1:1 채팅에서 인스타 맞팔을 할 수 있어요.</p>
        </div>
      )}

      <form onSubmit={send} className="border-t border-line bg-ink pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-2 px-3 py-3">
          <input value={text} onChange={(e) => setText(e.target.value.slice(0, 300))} placeholder={`'${nick}'(으)로 메시지 보내기…`} aria-label="메시지" className="min-h-11 flex-1 rounded-3xl border border-line bg-ink px-4 focus:outline-none" />
          {text.trim() && (
            <button type="submit" className="h-10 rounded-full px-3 font-semibold text-brand">
              보내기
            </button>
          )}
        </div>
        {error && <p className="pb-2 text-center text-sm text-lamp-ink">{error}</p>}
      </form>
    </div>
  );
}
