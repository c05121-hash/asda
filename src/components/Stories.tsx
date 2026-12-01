"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Avatar from "./Avatar";
import { usePlayer } from "./PlayerProvider";

type Story = {
  id: string;
  characterId: string;
  name: string;
  avatar: string | null;
  image: string;
  caption: string;
  condition: string;
  createdAt: number;
  liked: boolean;
  canReply: boolean;
};

const SEEN = "darak:seen-stories";

/** 오늘 올라온 스토리 동그라미 줄 + 전체 화면 보기 */
export default function Stories({ only }: { only?: string }) {
  const [stories, setStories] = useState<Story[]>([]);
  const [generating, setGenerating] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [seen, setSeen] = useState<string[]>([]);

  const load = useCallback(async () => {
    const res = await fetch("/api/stories", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setStories(data.stories);
    setGenerating(data.generating);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    try {
      setSeen(JSON.parse(localStorage.getItem(SEEN) ?? "[]"));
    } catch {}
  }, [load]);

  // 오늘 스토리를 만드는 중이면 15초마다 다시 확인
  useEffect(() => {
    if (!generating) return;
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [generating, load]);

  const list = only ? stories.filter((s) => s.characterId === only) : stories;
  // 사람별로 묶기
  const people = [...new Map(list.map((s) => [s.characterId, s])).values()];

  function markSeen(id: string) {
    setSeen((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      localStorage.setItem(SEEN, JSON.stringify(next));
      return next;
    });
  }

  if (people.length === 0 && !generating) return null;

  return (
    <>
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2" aria-label="스토리">
        {people.map((p) => {
          const all = list.filter((s) => s.characterId === p.characterId);
          const unseen = all.some((s) => !seen.includes(s.id));
          return (
            <li key={p.characterId}>
              <button type="button" onClick={() => setOpen(list.indexOf(all[0]))} className="flex w-18 flex-col items-center gap-1.5">
                <span className={`rounded-full p-[3px] ${unseen ? "bg-lamp" : "bg-line"}`}>
                  <span className="block rounded-full border-2 border-ink">
                    <Avatar name={p.name} id={p.characterId} imageUrl={p.avatar} size={60} />
                  </span>
                </span>
                <span className="w-full truncate text-center text-xs">{p.name}</span>
              </button>
            </li>
          );
        })}
        {generating && !only && (
          <li className="flex w-18 flex-col items-center gap-1.5 text-mist">
            <span className="grid size-[70px] place-items-center rounded-full border border-dashed border-line text-xs">…</span>
            <span className="text-xs">올리는 중</span>
          </li>
        )}
      </ul>
      {open !== null && list[open] && (
        <StoryViewer
          stories={list}
          index={open}
          onIndex={(i) => (i < 0 || i >= list.length ? setOpen(null) : setOpen(i))}
          onSeen={markSeen}
          onChanged={load}
        />
      )}
    </>
  );
}

function StoryViewer({
  stories,
  index,
  onIndex,
  onSeen,
  onChanged,
}: {
  stories: Story[];
  index: number;
  onIndex: (i: number) => void;
  onSeen: (id: string) => void;
  onChanged: () => void;
}) {
  const s = stories[index];
  const router = useRouter();
  const { refresh } = usePlayer();
  const [note, setNote] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => onSeen(s.id), [s.id, onSeen]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onIndex(-1);
      if (e.key === "ArrowRight") onIndex(index + 1);
      if (e.key === "ArrowLeft") onIndex(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, onIndex]);

  async function like() {
    const res = await fetch(`/api/stories/${s.id}/like`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (data.delta) setNote(`호감도 +${data.delta}`);
    onChanged();
    refresh();
  }

  const ago = Math.max(1, Math.round((now - s.createdAt) / 3600000));

  return (
    <div role="dialog" aria-modal="true" aria-label={`${s.name}님의 스토리`} className="fixed inset-0 z-50 flex items-center justify-center bg-black">
      <div className="relative flex h-full w-full max-w-md flex-col">
        <div className="absolute inset-x-0 top-0 z-10 flex gap-1 px-3 pt-[calc(env(safe-area-inset-top)+10px)]">
          {stories.map((x, i) => (
            <span key={x.id} className={`h-0.5 flex-1 rounded-full ${i <= index ? "bg-paper" : "bg-paper/30"}`} />
          ))}
        </div>
        <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-3 px-4 pt-[calc(env(safe-area-inset-top)+22px)]">
          <Avatar name={s.name} id={s.characterId} imageUrl={s.avatar} size={32} />
          <p className="text-sm font-semibold">{s.name}</p>
          <p className="text-sm text-paper/70">{ago}시간 · {s.condition}</p>
          <button type="button" onClick={() => onIndex(-1)} className="ml-auto grid size-10 place-items-center text-2xl" aria-label="닫기">
            ×
          </button>
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={s.image} alt={s.caption} className="h-full w-full object-cover" />
        <button type="button" aria-label="이전 스토리" onClick={() => onIndex(index - 1)} className="absolute top-20 bottom-28 left-0 w-1/3" />
        <button type="button" aria-label="다음 스토리" onClick={() => onIndex(index + 1)} className="absolute top-20 right-0 bottom-28 w-2/3" />
        {s.caption && (
          <p className="absolute inset-x-0 top-1/2 mx-auto w-fit max-w-[85%] rounded-lg bg-black/55 px-3 py-1.5 text-center">{s.caption}</p>
        )}

        <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-gradient-to-t from-black/70 px-4 pt-10 pb-[calc(env(safe-area-inset-bottom)+16px)]">
          {s.canReply ? (
            <button
              type="button"
              onClick={() => router.push(`/dm/${s.characterId}?story=${s.id}`)}
              className="h-11 flex-1 rounded-full border border-paper/60 px-4 text-left text-paper/80"
            >
              메시지 보내기…
            </button>
          ) : (
            <p className="flex-1 text-sm text-paper/70">맞팔이 되면 스토리에 답장할 수 있어요</p>
          )}
          <button type="button" onClick={like} aria-pressed={s.liked} aria-label="좋아요" className="grid size-11 place-items-center">
            <svg viewBox="0 0 24 24" className={`size-7 ${s.liked ? "fill-lamp stroke-lamp" : "fill-none stroke-paper"}`} strokeWidth={1.8}>
              <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
            </svg>
          </button>
        </div>
        {note && <p className="absolute inset-x-0 bottom-24 mx-auto w-fit rounded-full bg-paper px-3 py-1 text-sm font-medium text-ink">{note}</p>}
      </div>
    </div>
  );
}
