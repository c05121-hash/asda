"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { readDm, writeDm, type DmMessage } from "@/lib/chatIndex";
import { DATE_DAYS, DATE_PLACES, GIFTS } from "@/lib/gifts";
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
  const [input, setInput] = useState("");
  // 답장 계획: 서버가 정한 '읽는 시각'과 '답하는 시각' (내 시계 기준으로 바꿔 둔다)
  const [plan, setPlan] = useState<{ readAt: number; replyAt: number } | null>(null);
  const [readUpTo, setReadUpTo] = useState(0); // 이 시각까지 보낸 내 메시지는 읽음
  const [replying, setReplying] = useState(false); // 상대가 답장을 쓰는 중 (입력 중 표시)
  const [pendingPhoto, setPendingPhoto] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [panel, setPanel] = useState<"gift" | "date" | null>(null);
  const [dateDays, setDateDays] = useState<number>(1);
  const endRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<DmMessage[]>([]);
  const storyRef = useRef<string | undefined>(undefined); // 스토리 답장이면 다음 답장 때 같이 보낼 스토리 내용
  const replyingRef = useRef(false);
  const affinity = player?.affinity[character.id] ?? 0;

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  /** 서버 시각 → 내 시계 시각 */
  const toLocal = (serverNow: number, t: number) => t - serverNow + Date.now();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- DM 기록은 브라우저(localStorage)에 있다
    setMessages(readDm(character.id));
    setLoaded(true);
    // 내가 없는 동안 서버가 받아 둔 DM(선디엠, 스토리 답장, 다시 연락 등)을 가져온다
    fetch(`/api/dm/${character.id}`, { method: "POST" })
      .then((r) => r.json())
      .then((d: { messages?: { text: string; at: number }[] }) => {
        if (!d.messages?.length) return;
        const incoming: DmMessage[] = d.messages.flatMap((m) =>
          m.text.split(/\n\s*\n/).map((t, i) => ({ role: "model" as const, content: t.trim(), at: m.at + i })),
        );
        setMessages((prev) => [...prev, ...incoming]);
        refresh();
      })
      .catch(() => {});
    // 보내 두고 나간 메시지에 대한 답장 계획 (이미 시각이 지났으면 곧바로 받는다)
    fetch(`/api/dm/${character.id}/plan`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ peek: true }) })
      .then((r) => r.json())
      .then((d: { plan: { readAt: number; replyAt: number } | null; now: number }) => {
        if (d.plan) setPlan({ readAt: toLocal(d.now, d.plan.readAt), replyAt: toLocal(d.now, d.plan.replyAt) });
      })
      .catch(() => {});
  }, [character.id, refresh]);

  /** 답장 계획을 받는다 (이미 있으면 그대로: 여러 개 보내도 한 번에 읽고 답한다) */
  async function requestPlan() {
    try {
      const res = await fetch(`/api/dm/${character.id}/plan`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const d = await res.json();
      if (res.ok && d.plan) setPlan({ readAt: toLocal(d.now, d.plan.readAt), replyAt: toLocal(d.now, d.plan.replyAt) });
    } catch {
      setError("연결이 끊겼어요. 메시지는 보냈어요. 잠시 후 다시 열어 주세요.");
    }
  }

  // 계획한 시각이 되면 읽음 표시 → 답장
  useEffect(() => {
    if (!plan || replying) return;
    const now = Date.now();
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (plan.readAt > now) timers.push(setTimeout(() => setReadUpTo(Date.now()), plan.readAt - now));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 이미 지난 읽음 시각은 바로 반영
    else setReadUpTo((r) => Math.max(r, plan.readAt));
    // 내가 없는 동안 답장 시각이 지났으면, 그 시각에 온 답장으로 받는다
    const overdue = now - plan.replyAt > 60_000;
    timers.push(setTimeout(() => deliver({ at: overdue ? plan.replyAt : undefined }), Math.max(0, plan.replyAt - now)));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 계획이 바뀔 때만 타이머를 다시 건다
  }, [plan]);

  // 대화가 끊기면 캐릭터가 먼저 말을 걸거나 지금 하는 일을 사진으로 보낸다 (호감도가 높을수록 빨리)
  const nudged = useRef(false);
  const typedRef = useRef(0);
  useEffect(() => {
    if (!loaded || replying || plan || input || affinity < 30 || nudged.current) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "model") return;
    const wait = affinity >= 60 ? 45_000 : 90_000;
    const t = setTimeout(() => {
      nudged.current = true;
      deliver({ nudge: "idle" });
    }, wait);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 메시지·입력이 바뀔 때마다 타이머를 다시 건다
  }, [messages, replying, plan, input, loaded, affinity]);

  // 한참 입력하다 지우면 상대가 눈치챈다 ("뭐야 쓰다 말았어? 자?") — 상대가 대화방을 보고 있을 때만
  useEffect(() => {
    if (input.length >= 4) typedRef.current = input.length;
    if (input || typedRef.current < 4 || replying || plan || affinity < 20 || nudged.current) return;
    const last = messagesRef.current[messagesRef.current.length - 1];
    if (!last || last.role !== "model" || Date.now() - last.at > 5 * 60_000) return;
    const t = setTimeout(() => {
      typedRef.current = 0;
      nudged.current = true;
      deliver({ nudge: "typing" });
    }, 7000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 입력이 비었을 때만 타이머
  }, [input, replying, plan]);

  useEffect(() => {
    if (loaded) writeDm(character.id, messages);
  }, [messages, loaded, character.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, replying, pendingPhoto]);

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

  /**
   * 상대의 답장을 받는다. 답장을 쓰는 동안에도 나는 계속 보낼 수 있고,
   * 그때 보낸 메시지는 이번 답장이 끝난 뒤 다음 답장 계획으로 넘어간다.
   * at: 내가 없을 때 이미 온 답장이면 그 시각으로 찍는다
   */
  async function deliver(opts: { nudge?: "idle" | "typing"; at?: number } = {}) {
    if (replyingRef.current) return;
    replyingRef.current = true;
    setError(null);
    setReplying(true);
    const snapshot = messagesRef.current;
    const lastSent = snapshot.findLast((m) => m.role === "user")?.at ?? 0;
    const storyContext = storyRef.current;
    let later = false; // 이번 답장 뒤에 계획을 다시 세울지
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          characterId: character.id,
          story: opts.nudge ? undefined : storyContext,
          nudge: opts.nudge,
          messages: snapshot.map(({ role, content, image }) => ({ role, content, image })),
        }),
      });
      if (res.status === 425) {
        // 아직 답할 때가 아니다 (시계가 어긋남): 서버 계획을 다시 받는다
        const d = await res.json().catch(() => ({}));
        if (d.replyAt) later = true;
        return;
      }
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "답장을 받지 못했어요.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let raw = "";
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
          if (ev.d) raw += ev.d;
          else if (ev.done) done = ev;
        }
      }
      if (!opts.nudge) storyRef.current = undefined;
      setPlan(null);
      if (done?.ignored) {
        // 읽씹: 읽음 표시만 남는다
        setReplying(false);
        setReadUpTo(Date.now());
        setMessages((prev) => {
          const h = prev.slice();
          const li = h.findLastIndex((m) => m.role === "user" && m.at <= lastSent);
          if (li >= 0) h[li] = { ...h[li], noReply: true };
          return h;
        });
        return;
      }
      const text = done?.text ?? raw;
      const bubbles = text.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
      if (bubbles.length === 0 && !done?.photo) {
        if (!opts.nudge) throw new Error("답장이 오지 않았어요.");
        return;
      }
      setReadUpTo(Date.now());
      // 말풍선은 한 번에 오지 않고, 하나씩 쳐서 보낸다 (글이 길수록 조금 더 걸린다). 이미 지난 답장은 바로 보여 준다
      for (let i = 0; i < bubbles.length; i++) {
        if (!opts.at) await sleep(i === 0 ? 600 : Math.min(3200, 500 + bubbles[i].length * 45));
        const at = opts.at ? opts.at + i : Date.now();
        setMessages((prev) => [...prev, { role: "model", content: bubbles[i], at }]);
      }
      if (done?.coupled) setToast(`${character.name}님과 연인이 됐어요`);
      else if (done?.affinityDelta) setToast(`호감도 ${done.affinityDelta > 0 ? "+" : ""}${done.affinityDelta}`);
      refresh();
      setReplying(false);
      if (done?.photo) await sendPhoto(done.photo, done.story, bubbles[bubbles.length - 1] ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "연결이 끊겼어요.");
    } finally {
      replyingRef.current = false;
      setReplying(false);
      // 답장을 쓰는 동안 내가 더 보낸 메시지가 있으면 그것도 이어서 읽고 답한다
      if (later || messagesRef.current.some((m) => m.role === "user" && m.at > lastSent)) requestPlan();
    }
  }

  /** 내 메시지를 바로 띄우고, 상대의 답장 계획을 받는다 */
  function post(msg: DmMessage) {
    nudged.current = false;
    typedRef.current = 0;
    setMessages((prev) => [...prev, msg]);
    messagesRef.current = [...messagesRef.current, msg];
    // 상대가 답장을 쓰는 중이면 그게 끝난 뒤에 계획한다
    if (!replyingRef.current) requestPlan();
  }

  async function giveGift(id: string) {
    const g = GIFTS.find((x) => x.id === id);
    if (!g) return;
    setPanel(null);
    const res = await fetch("/api/gift", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ characterId: character.id, giftId: id }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "보내지 못했어요.");
    refresh();
    post({ role: "user", content: `🎁 ${g.name}`, at: Date.now() });
  }

  async function askDate(place: string) {
    setPanel(null);
    const res = await fetch("/api/date", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ characterId: character.id, days: dateDays, place }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "보내지 못했어요.");
    const when = DATE_DAYS.find(([d]) => d === dateDays)?.[1] ?? "";
    post({ role: "user", content: `${when} ${place} 갈래?`, at: Date.now() });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput("");
    setError(null);
    if (replyTo) {
      // 스토리 답장: 스토리 사진을 인용하고, 스토리 내용을 다음 답장 때 함께 보낸다
      storyRef.current = `${replyTo.caption} — ${replyTo.situation}`;
      router.replace(`/dm/${character.id}`);
      post({ role: "user", content: text, image: replyTo.image, at: Date.now() });
    } else {
      post({ role: "user", content: text, at: Date.now() });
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

      <main className="flex-1 overflow-y-auto" aria-live="polite" aria-busy={replying}>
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
                  seen={m.role === "user" && i === lastUserIndex && (i < all.length - 1 || Boolean(m.noReply) || (readUpTo > 0 && m.at <= readUpTo))}
                  noReply={Boolean(m.noReply) && i === all.length - 1}
                />
                </Fragment>
              );
            })}
            {(replying || pendingPhoto) && (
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
              {error}{" "}
              {plan && !replying && (
                <button type="button" onClick={() => deliver()} className="font-semibold underline">
                  다시 받기
                </button>
              )}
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
                    <button type="button" onClick={() => giveGift(g.id)} disabled={(player?.money ?? 0) < g.price} className="w-full rounded-xl border border-line px-3 py-2 text-left text-sm disabled:opacity-40">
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
                  {DATE_PLACES.map((pl) => (
                    <button key={pl} type="button" onClick={() => askDate(pl)} className="rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-40">
                      {pl}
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
              <button type="submit" className="mb-1 h-9 rounded-full px-3 font-semibold text-brand disabled:opacity-40">
                보내기
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
