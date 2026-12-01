"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { readDm, writeDm, type DmMessage } from "@/lib/chatIndex";
import { ADULT_DATE_PLACES, DATE_DAYS, DATE_PLACES, GIFTS, isAdultPlace } from "@/lib/gifts";
import { todayKST } from "@/lib/events";
import { SHOT_LABEL } from "@/lib/lookTypes";
import Avatar from "./Avatar";
import { affinityLabel, usePlayer } from "./PlayerProvider";

type Props = {
  character: { id: string; name: string; greeting: string; imageUrl: string | null };
  /** 답장하려는 스토리 (?story=id) */
  stories: { id: string; image: string; caption: string; situation: string }[];
};

type Photo = { kind: string; scene: string };
const MAX_LEN = 2000;
const PHOTO_LABEL: Record<string, string> = SHOT_LABEL;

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
  const [panel, setPanel] = useState<"gift" | "date" | null>(null);
  const [dateDays, setDateDays] = useState<number>(1);
  const endRef = useRef<HTMLDivElement>(null);
  const affinity = player?.affinity[character.id] ?? 0;

  useEffect(() => {
    const id = character.id;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- DM 기록은 브라우저(localStorage)에 있다
    setMessages(readDm(id));
    setLoaded(true);
    // 내가 없는 동안 서버가 받아 둔 DM(선디엠, 스토리 답장, 다시 연락 등)을 가져온다
    fetch(`/api/dm/${id}`, { method: "POST" })
      .then((r) => r.json())
      .then((d: { messages?: { text: string; at: number }[] }) => {
        if (!d.messages?.length) return;
        const incoming: DmMessage[] = d.messages.flatMap((m) =>
          m.text.split(/\n\s*\n/).map((t, i) => ({ role: "model" as const, content: t.trim(), at: m.at + i, auto: true })),
        );
        // 서버에서는 이미 꺼냈으니, 화면을 떠났어도 잃지 않게 이 사람의 기록에 바로 저장한다
        writeDm(id, [...readDm(id), ...incoming]);
        setMessages((prev) => [...prev, ...incoming]);
        refresh();
      })
      .catch(() => {});
  }, [character.id, refresh]);

  // 대화가 끊기면 캐릭터가 먼저 말을 걸거나 지금 하는 일을 사진으로 보낸다 (호감도가 높을수록 빨리)
  // 내 말에 대한 답 뒤에서만 한 번. 상대가 먼저 보낸 메시지(이별 통보·선디엠·이미 먼저 건 말) 뒤에는 다시 걸지 않는다.
  // nudged는 화면을 다시 열면 초기화되므로, 저장된 기록(auto 표시)으로도 막는다.
  const nudged = useRef(false);
  const typedRef = useRef(0);
  useEffect(() => {
    if (!loaded || busy || input || affinity < 30 || nudged.current || !canNudge(messages)) return;
    const wait = affinity >= 60 ? 45_000 : 90_000;
    const t = setTimeout(() => {
      nudged.current = true;
      send(messages, undefined, "idle");
    }, wait);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 메시지·입력이 바뀔 때마다 타이머를 다시 건다
  }, [messages, busy, input, loaded, affinity]);

  // 한참 입력하다 지우면 상대가 눈치챈다 ("뭐야 쓰다 말았어? 자?")
  useEffect(() => {
    if (input.length >= 4) typedRef.current = input.length;
    if (input || typedRef.current < 4 || busy || affinity < 20 || nudged.current || !canNudge(messages)) return;
    const t = setTimeout(() => {
      typedRef.current = 0;
      nudged.current = true;
      send(messages, undefined, "typing");
    }, 7000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 입력이 비었을 때만 타이머
  }, [input, busy]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, draft, waiting, pendingPhoto]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  async function sendPhoto(id: string, photo: Photo, story: boolean, caption: string) {
    setPendingPhoto(PHOTO_LABEL[photo.kind] ?? "사진");
    try {
      const res = await fetch("/api/photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ characterId: id, ...photo, story, caption }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        save(id, [...readDm(id), { role: "model", content: "", image: data.url, at: Date.now() }]);
        if (story) setToast(`${character.name}님이 스토리에도 올렸어요`);
      }
    } finally {
      setPendingPhoto(null);
    }
  }

  /** 화면 상태와 이 사람의 기록을 함께 바꾼다. 기록은 항상 이 채팅방의 키로만 쓴다 */
  function save(id: string, list: DmMessage[]) {
    writeDm(id, list);
    if (id === character.id) setMessages(list);
  }

  async function send(history: DmMessage[], storyContext?: string, nudge?: "idle" | "typing" | "date") {
    const id = character.id;
    // 내가 보낸 말은 답을 기다리지 않고 바로 남긴다 (중간에 다른 방으로 가도 사라지지 않게)
    if (!nudge) save(id, history);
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
          characterId: id,
          story: storyContext,
          nudge,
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
      let done: { text: string; affinityDelta: number; photo: Photo | null; story: boolean; ignored?: boolean; coupled?: boolean } | null = null;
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
      if (done?.ignored) {
        // 읽씹: 읽음 표시만 남는다
        const h = history.slice();
        const li = h.findLastIndex((m) => m.role === "user");
        if (li >= 0) h[li] = { ...h[li], noReply: true };
        save(id, h);
        return;
      }
      const text = done?.text ?? raw;
      const bubbles = text.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
      if (bubbles.length === 0 && !done?.photo) {
        if (nudge) return;
        throw new Error("답장이 오지 않았어요. 다시 보내 볼까요?");
      }
      const now = Date.now();
      // 답을 기다리는 동안 이 방에 새로 쌓인 메시지(선디엠 등)도 지키도록 저장된 기록 뒤에 붙인다
      const stored = readDm(id);
      const base = stored.length >= history.length ? stored : history;
      save(id, [...base, ...bubbles.map((b, i) => ({ role: "model" as const, content: b, at: now + i, ...(nudge ? { auto: true } : {}) }))]);
      setDraft([]);
      if (done?.coupled) setToast(`${character.name}님과 연인이 됐어요`);
      else if (done?.affinityDelta) setToast(`호감도 ${done.affinityDelta > 0 ? "+" : ""}${done.affinityDelta}`);
      refresh();
      if (done?.photo) await sendPhoto(id, done.photo, done.story, bubbles[bubbles.length - 1] ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "연결이 끊겼어요.");
      setDraft([]);
    } finally {
      setBusy(false);
      setWaiting(false);
    }
  }

  async function giveGift(id: string) {
    const g = GIFTS.find((x) => x.id === id);
    if (!g || busy) return;
    setPanel(null);
    const res = await fetch("/api/gift", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ characterId: character.id, giftId: id }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "보내지 못했어요.");
    refresh();
    send([...messages, { role: "user", content: `🎁 ${g.name}`, at: Date.now() }]);
  }

  // 오늘 이 사람과 잡힌 데이트 약속 → 채팅 위에 '데이트하러 가기' 버튼
  const todayDate = (player?.dates ?? []).find((d) => d.charId === character.id && d.status === "accepted" && d.date === todayKST());
  const places: readonly string[] = player?.adult ? [...DATE_PLACES, ...ADULT_DATE_PLACES] : DATE_PLACES;

  async function goDate(id: string) {
    if (busy) return;
    setBusy(true);
    const res = await fetch("/api/date/go", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || data.error) return setError(data.error ?? "데이트를 진행하지 못했어요.");
    await refresh();
    setToast(`${character.name}님과 ${data.place} 데이트를 했어요${data.delta > 0 ? ` · 호감도 +${data.delta}` : ""}`);
    // 데이트를 마치고 헤어진 뒤 상대가 먼저 연락한다
    setTimeout(() => send(readDm(character.id), undefined, "date"), 2500);
  }

  async function askDate(place: string) {
    if (busy) return;
    setPanel(null);
    const res = await fetch("/api/date", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ characterId: character.id, days: dateDays, place }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "보내지 못했어요.");
    const when = DATE_DAYS.find(([d]) => d === dateDays)?.[1] ?? "";
    send([...messages, { role: "user", content: `${when} ${place} 갈래?`, at: Date.now() }]);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    typedRef.current = 0;
    nudged.current = false;
    if (replyTo) {
      // 스토리 답장: 스토리 사진을 인용하고, 스토리 내용을 함께 보낸다
      const quoted: DmMessage = { role: "user", content: text, image: replyTo.image, at: Date.now() };
      router.replace(`/dm/${character.id}`);
      send([...messages, quoted], `${replyTo.caption} — ${replyTo.situation}`);
    } else {
      send([...messages, { role: "user", content: text, at: Date.now() }]);
    }
  }

  const all: DmMessage[] = character.greeting ? [{ role: "model", content: character.greeting, at: 0 }, ...messages] : messages;
  const lastUserIndex = all.findLastIndex((m) => m.role === "user");

  return (
    <div className="flex h-dvh flex-col">
      <header className="border-b border-line bg-ink pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-3 py-2.5 md:max-w-none md:px-6 md:py-3.5">
          <Link href="/dm" className="grid size-10 place-items-center text-paper md:hidden" aria-label="메시지 목록으로">
            <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-none stroke-current" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M15 4.5 7.5 12l7.5 7.5" /></svg>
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

      {todayDate && (
        <div className="border-b border-line bg-ink-raised">
          <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 py-2.5">
            <p className="min-w-0 flex-1 text-sm">
              <span className="font-semibold">오늘 {todayDate.place} 데이트 약속</span>
              <span className="text-mist"> · 만나러 가면 데이트가 진행돼요</span>
            </p>
            <button type="button" onClick={() => goDate(todayDate.id)} disabled={busy} className="h-9 shrink-0 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
              데이트하러 가기
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 overflow-y-auto" aria-live="polite" aria-busy={busy}>
        <div className="mx-auto w-full max-w-2xl px-3 pt-6 pb-4">
          <div className="mb-8 flex flex-col items-center text-center">
            <Avatar name={character.name} id={character.id} imageUrl={character.imageUrl} size={88} />
            <p className="mt-3 text-lg font-semibold">{character.name}</p>
            <p className="text-sm text-mist">{affinityLabel(affinity)} · 다락</p>
            <Link href={`/characters/${character.id}`} className="mt-3 rounded-lg bg-ink-raised px-4 py-1.5 text-sm font-semibold">
              프로필 보기
            </Link>
          </div>

          <ol className="space-y-1">
            {all.map((m, i) => {
              const next = all[i + 1];
              const prev = all[i - 1];
              const lastOfGroup = !next || next.role !== m.role;
              // 한 시간 넘게 비면 가운데에 시각을 찍는다
              const stamp = m.at > 0 && (!prev || prev.at === 0 || m.at - prev.at > 3_600_000);
              return (
                <Fragment key={i}>
                  {stamp && (
                    <li className="py-3 text-center text-xs font-semibold text-mist">
                      {new Date(m.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" })}
                    </li>
                  )}
                <Bubble
                  m={m}
                  showAvatar={m.role === "model" && lastOfGroup}
                  character={character}
                  spaced={lastOfGroup}
                  seen={m.role === "user" && i === lastUserIndex && (i < all.length - 1 || Boolean(m.noReply))}
                  noReply={Boolean(m.noReply) && i === all.length - 1}
                />
                </Fragment>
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
            <p role="alert" className="mt-4 text-center text-sm text-lamp-ink">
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
        {panel && (
          <div className="mx-auto w-full max-w-2xl border-t border-line px-4 pt-3">
            {panel === "gift" ? (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {GIFTS.map((g) => (
                  <li key={g.id}>
                    <button type="button" onClick={() => giveGift(g.id)} disabled={busy || (player?.money ?? 0) < g.price} className="w-full rounded-xl border border-line px-3 py-2 text-left text-sm disabled:opacity-40">
                      <span className="block font-medium">{g.name}</span>
                      <span className="text-xs text-mist">{g.price.toLocaleString("ko-KR")}만 원</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-2">
                <div className="flex gap-2">
                  {DATE_DAYS.map(([d, label]) => (
                    <button key={d} type="button" onClick={() => setDateDays(d)} className={`rounded-full border px-3 py-1 text-sm ${dateDays === d ? "border-paper font-semibold" : "border-line text-mist"}`}>
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {places.map((pl) => (
                    <button
                      key={pl}
                      type="button"
                      onClick={() => askDate(pl)}
                      disabled={busy}
                      className={`rounded-xl border px-3 py-2 text-sm disabled:opacity-40 ${isAdultPlace(pl) ? "border-brand text-brand" : "border-line"}`}
                    >
                      {isAdultPlace(pl) ? `🔞 ${pl}` : pl}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        <div className="mx-auto flex w-full max-w-2xl items-end gap-2 px-3 py-3">
          <button type="button" onClick={() => setPanel(panel === "gift" ? null : "gift")} aria-label="선물" aria-pressed={panel === "gift"} className="grid size-11 shrink-0 place-items-center text-xl">
            🎁
          </button>
          <button type="button" onClick={() => setPanel(panel === "date" ? null : "date")} aria-label="데이트 약속" aria-pressed={panel === "date"} className="grid size-11 shrink-0 place-items-center text-xl">
            📅
          </button>
          <label htmlFor="msg" className="sr-only">
            메시지
          </label>
          <div className="flex min-h-11 flex-1 items-end rounded-3xl border border-line bg-ink pr-1 focus-within:border-mist">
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
              <button type="submit" disabled={busy} className="mb-1 h-9 rounded-full px-3 font-semibold text-brand disabled:opacity-40">
                보내기
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

/** 먼저 말을 걸어도 되는지: 마지막 내 메시지 뒤의 상대 메시지가 내 말에 대한 답일 때만 */
function canNudge(list: DmMessage[]) {
  const li = list.findLastIndex((m) => m.role === "user");
  if (li < 0) return false;
  const tail = list.slice(li + 1);
  // 예전 기록에는 auto 표시가 없어서, 답이 길게 이어져 있으면 이미 먼저 말을 건 것으로 본다
  return tail.length > 0 && tail.length <= 4 && !tail.some((m) => m.auto);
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
  noReply,
}: {
  m: DmMessage;
  showAvatar: boolean;
  character: Props["character"];
  spaced: boolean;
  seen?: boolean;
  noReply?: boolean;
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
              className={`rounded-[22px] px-3.5 py-2 text-[15px] leading-snug whitespace-pre-wrap ${
                mine ? "bg-brand text-white" : "bg-ink-raised"
              }`}
            >
              {m.content}
            </p>
          )}
        </div>
      </div>
      {seen && <p className="mt-1 pr-1 text-right text-xs text-mist">{noReply ? "읽음 · 답장이 없어요" : "읽음"}</p>}
    </li>
  );
}
