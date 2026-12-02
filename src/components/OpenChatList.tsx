"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type Room = { id: string; title: string; topic: string; emoji: string; count: number; joined: boolean; mine: boolean };

/** 오픈채팅방 목록 + 방 만들기 */
export default function OpenChatList() {
  const router = useRouter();
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [ideas, setIdeas] = useState<{ title: string; topic: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/openchat")
      .then((r) => r.json())
      .then((d) => {
        if (!d.rooms) return setError(d.error ?? "불러오지 못했어요.");
        setRooms(d.rooms);
        setIdeas(d.ideas ?? []);
      })
      .catch(() => setError("불러오지 못했어요."));
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/openchat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, topic }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      return setError(d.error ?? "방을 만들지 못했어요.");
    }
    // 만든 방에는 바로 참가한다
    await fetch(`/api/openchat/${d.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ join: true }) });
    router.push(`/openchat/${d.id}`);
  }

  const field = "w-full rounded-xl border border-line bg-ink-raised px-4 py-3 text-sm focus:border-paper focus:outline-none";
  return (
    <div>
      <div className="flex items-center justify-between px-4 py-3">
        <p className="text-sm text-mist">익명으로 참가해요. 방마다 최대 10명.</p>
        <button type="button" onClick={() => setMaking((v) => !v)} aria-expanded={making} className="h-9 rounded-lg bg-brand px-3 text-sm font-semibold text-white">
          {making ? "닫기" : "방 만들기"}
        </button>
      </div>
      {making && (
        <form onSubmit={create} className="mx-4 mb-4 space-y-2 rounded-2xl border border-line p-4">
          <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 30))} placeholder="방 제목 (예: 서울 맛집 공유)" aria-label="방 제목" className={field} />
          <input value={topic} onChange={(e) => setTopic(e.target.value.slice(0, 60))} placeholder="주제 (예: 서울 맛집·카페 추천)" aria-label="주제" className={field} />
          {ideas.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {ideas.map((i) => (
                <button key={i.title} type="button" onClick={() => (setTitle(i.title), setTopic(i.topic))} className="rounded-full border border-line px-3 py-1 text-xs text-mist">
                  {i.title}
                </button>
              ))}
            </div>
          )}
          <button type="submit" disabled={busy || title.trim().length < 2 || topic.trim().length < 2} className="h-11 w-full rounded-xl bg-brand font-semibold text-white disabled:opacity-50">
            {busy ? "사람들 모으는 중…" : "만들고 들어가기"}
          </button>
        </form>
      )}
      {error && <p className="px-6 py-3 text-center text-sm text-lamp-ink">{error}</p>}
      {!rooms ? (
        <p className="px-6 py-16 text-center text-sm text-mist">오픈채팅방을 찾는 중… (처음엔 조금 걸려요)</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {rooms.map((r) => (
            <li key={r.id}>
              <Link href={`/openchat/${r.id}`} className="flex items-center gap-3 px-4 py-3.5">
                <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-ink-raised text-2xl" aria-hidden>
                  {r.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {r.title}
                    {r.mine && <span className="ml-1.5 text-xs font-normal text-mist">내가 만든 방</span>}
                  </span>
                  <span className="block truncate text-sm text-mist">{r.topic}</span>
                </span>
                <span className="shrink-0 text-right text-sm">
                  <span className="block text-mist">👤 {r.count}/10</span>
                  {r.joined ? <span className="block text-xs font-semibold text-brand">참여 중</span> : <span className="block text-xs text-mist">참가하기</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
