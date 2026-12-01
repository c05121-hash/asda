"use client";

import Link from "next/link";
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
export default function Stories({ only, withMe }: { only?: string; withMe?: boolean }) {
  const { player } = usePlayer();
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

  // 내 스토리 (24시간 이내). 현재 시각은 화면에 붙은 뒤에 읽는다
  const [now, setNow] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
  }, []);
  const mine: Story[] = withMe
    ? (player?.stories ?? [])
        .filter((x) => now > 0 && now - x.at < 86_400_000)
        .map((x) => ({
          id: x.id,
          characterId: "me",
          name: player?.profile?.nickname ?? "나",
          avatar: player?.avatarUrl ?? null,
          image: x.imageUrl,
          caption: x.caption,
          condition: `조회 ${x.views}`,
          createdAt: x.at,
          liked: false,
          canReply: false,
        }))
    : [];
  const raw = only ? stories.filter((s) => s.characterId === only) : [...mine, ...stories];
  // 사람별로 묶는다: 동그라미 하나가 한 사람이고, 그 사람의 스토리를 올린 순서대로 다 본 뒤 다음 사람으로 넘어간다
  const people = [...new Map(raw.map((s) => [s.characterId, s])).values()];
  const list = people.flatMap((p) => raw.filter((s) => s.characterId === p.characterId).sort((a, b) => a.createdAt - b.createdAt));

  function markSeen(id: string) {
    setSeen((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      localStorage.setItem(SEEN, JSON.stringify(next));
      return next;
    });
  }

  if (people.length === 0 && !generating && !withMe) return null;

  return (
    <>
      <ul className="no-scrollbar flex gap-3.5 overflow-x-auto px-3 pt-2 md:px-0" aria-label="스토리">
        {withMe && mine.length === 0 && (
          <li>
            <Link href="/create/post?kind=story" className="flex w-[70px] flex-col items-center gap-1">
              <span className="relative p-[3px]">
                <Avatar name={player?.profile?.nickname ?? "나"} id="me" imageUrl={player?.avatarUrl} size={62} />
                <span className="absolute right-0.5 bottom-0.5 grid size-5 place-items-center rounded-full border-2 border-ink bg-brand text-sm leading-none text-white" aria-hidden>
                  +
                </span>
              </span>
              <span className="w-full truncate text-center text-xs text-mist">내 스토리</span>
            </Link>
          </li>
        )}
        {people.map((p) => {
          const all = list.filter((s) => s.characterId === p.characterId);
          const unseen = all.some((s) => !seen.includes(s.id));
          return (
            <li key={p.characterId}>
              <button type="button" onClick={() => setOpen(list.indexOf(all.find((s) => !seen.includes(s.id)) ?? all[0]))} className="flex w-[70px] flex-col items-center gap-1">
                <span className={`rounded-full p-[2.5px] ${unseen && p.characterId !== "me" ? "bg-lamp" : "bg-line"}`}>
                  <span className="block rounded-full border-[3px] border-ink">
                    <Avatar name={p.name} id={p.characterId} imageUrl={p.avatar} size={58} />
                  </span>
                </span>
                <span className={`w-full truncate text-center text-xs ${p.characterId === "me" ? "text-mist" : ""}`}>{p.characterId === "me" ? "내 스토리" : p.name}</span>
              </button>
            </li>
          );
        })}
        {generating && !only && (
          <li className="flex w-[70px] flex-col items-center gap-1 text-mist">
            <span className="grid size-[66px] place-items-center rounded-full border border-dashed border-line text-xs">…</span>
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

/** 프로필 사진: 오늘 스토리가 있으면 테두리가 생기고 누르면 스토리를 본다 */
export function StoryAvatar({ id, name, imageUrl, sizes }: { id: string; name: string; imageUrl: string | null; sizes: [number, number] }) {
  const [stories, setStories] = useState<Story[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [seen, setSeen] = useState<string[]>([]);
  const load = useCallback(async () => {
    const res = await fetch("/api/stories", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setStories((data.stories as Story[]).filter((s) => s.characterId === id).sort((a, b) => a.createdAt - b.createdAt));
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    try {
      setSeen(JSON.parse(localStorage.getItem(SEEN) ?? "[]"));
    } catch {}
  }, [load]);
  const markSeen = useCallback((sid: string) => {
    setSeen((prev) => {
      if (prev.includes(sid)) return prev;
      const next = [...prev, sid];
      localStorage.setItem(SEEN, JSON.stringify(next));
      return next;
    });
  }, []);

  const pics = (
    <>
      <Avatar name={name} id={id} imageUrl={imageUrl} size={stories.length ? sizes[0] - 6 : sizes[0]} className="md:hidden" />
      <Avatar name={name} id={id} imageUrl={imageUrl} size={stories.length ? sizes[1] - 6 : sizes[1]} className="hidden md:block" />
    </>
  );
  if (stories.length === 0) return <span className="shrink-0">{pics}</span>;
  const unseen = stories.some((s) => !seen.includes(s.id));
  return (
    <>
      <button type="button" onClick={() => setOpen(0)} aria-label={`${name}님의 스토리 보기`} className={`shrink-0 rounded-full p-[2.5px] ${unseen ? "bg-lamp" : "bg-line"}`}>
        <span className="block rounded-full border-[3px] border-ink">{pics}</span>
      </button>
      {open !== null && stories[open] && (
        <StoryViewer stories={stories} index={open} onIndex={(i) => (i < 0 || i >= stories.length ? setOpen(null) : setOpen(i))} onSeen={markSeen} onChanged={load} />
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
  // 위쪽 막대는 지금 보는 사람의 스토리만 (막대 하나 = 그 사람의 스토리 한 장)
  const mineOnly = stories.filter((x) => x.characterId === s.characterId);
  const pos = mineOnly.indexOf(s);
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
    <div role="dialog" aria-modal="true" aria-label={`${s.name}님의 스토리`} className="fixed inset-0 z-50 flex items-center justify-center bg-black text-white">
      <div className="relative flex h-full w-full max-w-md flex-col">
        <div className="absolute inset-x-0 top-0 z-10 flex gap-1 px-3 pt-[calc(env(safe-area-inset-top)+10px)]">
          {mineOnly.map((x, i) => (
            <span key={x.id} className={`h-0.5 flex-1 rounded-full ${i <= pos ? "bg-white" : "bg-white/30"}`} />
          ))}
        </div>
        <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-3 px-4 pt-[calc(env(safe-area-inset-top)+22px)]">
          <Avatar name={s.name} id={s.characterId} imageUrl={s.avatar} size={32} />
          <p className="text-sm font-semibold">{s.name}</p>
          <p className="text-sm text-white/70">{ago}시간 · {s.condition}</p>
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

        {s.characterId !== "me" && <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-gradient-to-t from-black/70 px-4 pt-10 pb-[calc(env(safe-area-inset-bottom)+16px)]">
          {s.canReply ? (
            <button
              type="button"
              onClick={() => router.push(`/dm/${s.characterId}?story=${s.id}`)}
              className="h-11 flex-1 rounded-full border border-white/60 px-4 text-left text-white/80"
            >
              메시지 보내기…
            </button>
          ) : (
            <span className="flex-1" />
          )}
          <button type="button" onClick={like} aria-pressed={s.liked} aria-label="좋아요" className="grid size-11 place-items-center">
            <svg viewBox="0 0 24 24" className={`size-7 ${s.liked ? "fill-lamp stroke-lamp" : "fill-none stroke-white"}`} strokeWidth={1.8}>
              <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
            </svg>
          </button>
        </div>}
        {note && <p className="absolute inset-x-0 bottom-24 mx-auto w-fit rounded-full bg-white px-3 py-1 text-sm font-medium text-black">{note}</p>}
      </div>
    </div>
  );
}
