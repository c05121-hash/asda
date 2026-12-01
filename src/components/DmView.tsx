"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { canNudge, mergeDm, msgKey, newMsgId, readDm, writeDm, type DmMessage } from "@/lib/chatIndex";
import { todayKST } from "@/lib/events";
import { ADULT_DATE_PLACES, DATE_DAYS, DATE_PLACES, GIFT_CATEGORIES, GIFTS } from "@/lib/gifts";
import { SHOT_LABEL } from "@/lib/lookTypes";
import Avatar from "./Avatar";
import { usePlayer } from "./PlayerProvider";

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
  /**
   * 메시지를 붙이고 그 캐릭터의 기록(localStorage)에 바로 저장한다.
   * 방을 옮겨 이 화면이 숨겨져 있어도(효과가 안 도는 상태) 도착한 답장이 사라지지 않게.
   */
  const addMsg = (m: DmMessage) => {
    writeDm(character.id, mergeDm(readDm(character.id), [m]));
    setMessages((prev) => (prev.some((x) => msgKey(x) === msgKey(m)) ? prev : [...prev, m]));
  };
  const storyRef = useRef<string | undefined>(undefined); // 스토리 답장이면 다음 답장 때 같이 보낼 스토리 내용
  const replyingRef = useRef(false);
  const affinity = player?.affinity[character.id] ?? 0;
  // 서버가 찍고 있는 사진 (새로고침·다른 화면에 갔다 와도 이어서 보인다)
  const serverPhoto = player?.photoJobs?.[character.id] ?? null;

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  /** 서버 시각 → 내 시계 시각 */
  const toLocal = (serverNow: number, t: number) => t - serverNow + Date.now();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- DM 기록은 브라우저(localStorage)에 있다
    setMessages(readDm(character.id));
    messagesRef.current = readDm(character.id);
    setLoaded(true);
    // 서버 기록과 합친다: 다른 기기·지워진 브라우저에서도 이어지고, 브라우저에만 있던 예전 기록은 서버로 옮긴다
    fetch(`/api/dm/${character.id}/log?limit=1000`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (d: { messages: DmMessage[] } | null) => {
        if (!d) return;
        const local = readDm(character.id);
        const onServer = new Set(d.messages.map(msgKey));
        writeDm(character.id, mergeDm(readDm(character.id), d.messages));
        setMessages((prev) => mergeDm(prev, d.messages));
        const missing = local.filter((m) => !onServer.has(msgKey(m)));
        for (let i = 0; i < missing.length; i += 500) {
          await fetch(`/api/dm/${character.id}/log`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: missing.slice(i, i + 500).map(toLog) }) }).catch(() => {});
        }
      })
      .catch(() => {});
    // 내가 없는 동안 온 DM(답장, 선디엠, 스토리 답장, 다시 연락 등)과 보내 두고 나간 메시지의 답장 계획
    pullInbox(false).then(() => peekPlan());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 대화방을 열 때 한 번
  }, [character.id]);

  // 화면을 보고 있는 동안: 답장 시각이 지났는데 아직 못 받았거나(폰 화면이 꺼졌다 켜짐 등), 상대가 먼저 보낸 DM이 있으면 받는다
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible" || replyingRef.current) return;
      if (planRef.current && Date.now() >= planRef.current.replyAt) receive();
      // 계획이 있어도 받은 편지함은 늘 확인한다 (먼저 온 DM이 쌓여 목록에 읽지 않음으로 남지 않게)
      else pullInbox(true);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") pullInbox(false).then(() => peekPlan());
    };
    const t = setInterval(tick, 15_000);
    // 실시간: 서버에서 바뀐 게 있다고 신호가 오면 바로 받는다
    window.addEventListener("darak:live", tick);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      window.removeEventListener("darak:live", tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 함수들은 ref로 최신 상태를 본다
  }, [character.id]);

  const planRef = useRef<{ readAt: number; replyAt: number } | null>(null);
  useEffect(() => {
    planRef.current = plan;
  }, [plan]);

  const applyPlan = (d: { plan: { readAt: number; replyAt: number } | null; now: number }) =>
    setPlan(d.plan ? { readAt: toLocal(d.now, d.plan.readAt), replyAt: toLocal(d.now, d.plan.replyAt) } : null);

  async function peekPlan() {
    const d = await fetch(`/api/dm/${character.id}/plan`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ peek: true }) })
      .then((r) => r.json())
      .catch(() => null);
    if (d) applyPlan(d);
  }

  /** 지금 대화를 맡기고 답장 계획을 받는다 (이미 있으면 메시지 수만큼 늦춰진다: 여러 개 보내면 다 읽고 한 번에 답한다) */
  async function requestPlan() {
    try {
      const res = await fetch(`/api/dm/${character.id}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: messagesRef.current.slice(-40).map(({ id, at, role, content, image, imageNote }) => ({ id, at, role, content, image: image?.slice(0, 300), imageNote })),
          story: storyRef.current,
        }),
      });
      const d = await res.json();
      if (res.ok) applyPlan(d);
      storyRef.current = undefined;
    } catch {
      setError("연결이 끊겼어요. 메시지는 보냈어요. 잠시 후 다시 열어 주세요.");
    }
  }

  /**
   * 서버가 받아 둔 DM을 가져와 붙인다. live면 방금 온 답장을 '입력 중' 뒤에 하나씩 보여 주고,
   * 오래전에 온 것(내가 없을 때 온 답장)은 그 시각으로 한꺼번에 붙인다.
   */
  async function pullInbox(live: boolean): Promise<boolean> {
    const d = await fetch(`/api/dm/${character.id}`, { method: "POST" })
      .then((r) => r.json())
      .catch(() => null);
    const items: { id: string; text: string; at: number; photo?: Photo & { story: boolean }; ignored?: boolean; storyImage?: string; image?: string }[] = d?.messages ?? [];
    if (!items.length) return false;
    for (const item of items) {
      if (item.ignored) {
        // 읽씹: 내 마지막 메시지에 읽음만 남는다
        setReadUpTo(Date.now());
        const markIgnored = (list: DmMessage[]) => {
          const h = list.slice();
          const li = h.findLastIndex((m) => m.role === "user");
          if (li >= 0) h[li] = { ...h[li], noReply: true };
          return h;
        };
        // 그 사람 기록에도 바로 저장
        writeDm(character.id, markIgnored(readDm(character.id)));
        setMessages(markIgnored);
        continue;
      }
      setReadUpTo(Date.now());
      // 내 스토리에 단 답장: 스토리 사진을 인용해 먼저 보여 준다
      if (item.storyImage) addMsg({ id: `${item.id}:story`, role: "model", content: "내 스토리에 답장함", image: item.storyImage, at: item.at - 1 });
      const bubbles = item.text.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
      const fresh = live && Date.now() - item.at < 120_000;
      if (fresh) setReplying(true);
      for (let i = 0; i < bubbles.length; i++) {
        // 말풍선은 한 번에 오지 않고 하나씩 쳐서 보낸다 (글이 길수록 조금 더 걸린다)
        if (fresh) await sleep(i === 0 ? 700 : Math.min(3200, 500 + bubbles[i].length * 45));
        const at = fresh ? Date.now() : item.at + i;
        addMsg({ id: `${item.id}:${i}`, role: "model", content: bubbles[i], at });
      }
      // 사진 (서버가 따로 찍어서 보낸 것)
      if (item.image) {
        if (fresh) await sleep(900);
        addMsg({ id: `${item.id}:img`, role: "model", content: "", image: item.image, at: fresh ? Date.now() : item.at + bubbles.length });
      }
      if (fresh) setReplying(false);
      // 예전 방식(사진 찍기 요청만 온 것): 기다리지 않고 따로 찍는다 (그동안 대화는 계속)
      if (item.photo) void sendPhoto({ kind: item.photo.kind, scene: item.photo.scene }, item.photo.story, bubbles.at(-1) ?? "");
    }
    refresh();
    return true;
  }

  /** 답장 시각: 서버가 아직 안 보냈으면 지금 만들게 하고 받아 온다 */
  async function receive() {
    if (replyingRef.current) return;
    replyingRef.current = true;
    setReplying(true); // 입력 중…
    setError(null);
    try {
      await fetch(`/api/dm/${character.id}/deliver`, { method: "POST" });
      await pullInbox(true);
      // 답장을 쓰는 동안 내가 더 보낸 메시지가 있으면 이어지는 계획이 남아 있다
      await peekPlan();
    } catch {
      setError("답장을 받지 못했어요.");
    } finally {
      replyingRef.current = false;
      setReplying(false);
    }
  }

  // 계획한 시각: 읽음 표시 → (읽은 뒤 메시지 수만큼 지나서) 답장
  useEffect(() => {
    if (!plan) return;
    const now = Date.now();
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (plan.readAt > now) timers.push(setTimeout(() => setReadUpTo(Date.now()), plan.readAt - now));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 이미 지난 읽음 시각은 바로 반영
    else setReadUpTo((r) => Math.max(r, Date.now()));
    timers.push(setTimeout(() => receive(), Math.max(0, plan.replyAt - now)));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 계획이 바뀔 때만 타이머를 다시 건다
  }, [plan]);

  // 대화가 끊기면 캐릭터가 먼저 말을 걸거나 지금 하는 일을 사진으로 보낸다 (호감도가 높을수록 빨리)
  const nudged = useRef(false);
  const typedRef = useRef(0);
  useEffect(() => {
    if (!loaded || replying || plan || input || affinity < 30 || nudged.current) return;
    // 내 메시지에 대한 답장 뒤에서 한 번만 (다시 열 때마다 반복하지 않게, 선디엠·이별 통보 뒤에는 안 함)
    if (!canNudge(messages)) return;
    const wait = affinity >= 60 ? 45_000 : 90_000;
    const t = setTimeout(() => {
      nudged.current = true;
      nudgeReply("idle");
    }, wait);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 메시지·입력이 바뀔 때마다 타이머를 다시 건다
  }, [messages, replying, plan, input, loaded, affinity]);

  // 한참 입력하다 지우면 상대가 눈치챈다 ("뭐야 쓰다 말았어? 자?") — 상대가 대화방을 보고 있을 때만
  useEffect(() => {
    if (input.length >= 4) typedRef.current = input.length;
    if (input || typedRef.current < 4 || replying || plan || affinity < 20 || nudged.current) return;
    const last = messagesRef.current[messagesRef.current.length - 1];
    if (!last || !canNudge(messagesRef.current) || Date.now() - last.at > 5 * 60_000) return;
    const t = setTimeout(() => {
      typedRef.current = 0;
      nudged.current = true;
      nudgeReply("typing");
    }, 7000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 입력이 비었을 때만 타이머
  }, [input, replying, plan]);

  useEffect(() => {
    // 지금 화면 상태로 덮어쓰지 않고, 그 사람 기록과 합쳐서 저장 (다른 방 상태가 섞이지 않게)
    if (loaded) writeDm(character.id, mergeDm(readDm(character.id), messages));
  }, [messages, loaded, character.id]);

  // 서버 기록에도 최근 메시지를 올린다 (같은 메시지는 서버가 한 번만 받는다). 사진·선물 메시지처럼 브라우저에서 생긴 것도 남게
  useEffect(() => {
    if (!loaded || !messages.length) return;
    const t = setTimeout(() => {
      fetch(`/api/dm/${character.id}/log`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: messages.slice(-40).map(toLog) }) }).catch(() => {});
    }, 2000);
    return () => clearTimeout(t);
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
        addMsg({ id: newMsgId(), role: "model", content: "", image: data.url, at: Date.now() });
        if (story) setToast(`${character.name}님이 스토리에도 올렸어요`);
      } else {
        // 사진을 못 보냈으면 보낸 척으로 남지 않게 자연스럽게 알린다
        addMsg({ id: newMsgId(), role: "model", content: "아 사진이 안 보내지네ㅠ 이따 다시 보낼게", at: Date.now() });
      }
    } finally {
      setPendingPhoto(null);
    }
  }

  /** 화면을 보고 있을 때 상대가 먼저 말을 거는 메시지 (대화가 끊김·입력하다 지움) */
  async function nudgeReply(nudge: "idle" | "typing") {
    if (replyingRef.current || planRef.current) return;
    replyingRef.current = true;
    setError(null);
    setReplying(true);
    const snapshot = messagesRef.current;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ characterId: character.id, nudge, requestId: newMsgId(), messages: snapshot.slice(-40).map(({ role, content, image }) => ({ role, content, image })) }),
      });
      if (!res.ok || !res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let raw = "";
      let done: { text: string; photo: Photo | null; story: boolean } | null = null;
      let broken = false;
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
          else if (ev.error) broken = true;
        }
      }
      // 끝까지 받은(done) 답장만 붙인다. 중간에 끊긴 일부 글자는 버린다 (먼저 말 걸기라 조용히 넘어간다)
      if (!done || broken) return;
      void raw;
      const bubbles = done.text.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
      for (let i = 0; i < bubbles.length; i++) {
        await sleep(i === 0 ? 600 : Math.min(3200, 500 + bubbles[i].length * 45));
        addMsg({ id: `nudge-${newMsgId()}`, role: "model", content: bubbles[i], at: Date.now() });
      }
      setReplying(false);
      if (done.photo) void sendPhoto(done.photo, done.story, bubbles.at(-1) ?? "");
    } catch {
      // 먼저 말 걸기는 실패해도 조용히 넘어간다
    } finally {
      replyingRef.current = false;
      setReplying(false);
    }
  }

  /** 내 메시지를 바로 띄우고, 대화를 맡겨 답장 계획을 받는다 (답장을 쓰는 중이어도 메시지 수만큼 늦춰진다) */
  function post(input: DmMessage) {
    nudged.current = false;
    typedRef.current = 0;
    const msg = { ...input, id: input.id ?? newMsgId() };
    addMsg(msg);
    messagesRef.current = [...messagesRef.current, msg];
    requestPlan();
  }

  // 선물: 고른 뒤 카드 메시지를 쓰고 보낸다
  const [giftCat, setGiftCat] = useState<(typeof GIFT_CATEGORIES)[number]>("간식");
  const [giftPick, setGiftPick] = useState<string | null>(null);
  const [giftNote, setGiftNote] = useState("");
  const [giftBusy, setGiftBusy] = useState(false);
  /** DM에서 인스타 맞팔하기 (오픈채팅에서 넘어온 사람 등) */
  const [following, setFollowing] = useState(false);
  async function followBack() {
    setFollowing(true);
    const res = await fetch(`/api/follow/${character.id}`, { method: "POST" });
    const d = await res.json().catch(() => ({}));
    setFollowing(false);
    setToast(d.status === "mutual" ? `${character.name}님과 맞팔했어요` : d.status === "requested" ? "팔로우 요청을 보냈어요" : (d.error ?? "팔로우하지 못했어요"));
    refresh();
  }

  async function giveGift(id: string) {
    const g = GIFTS.find((x) => x.id === id);
    if (!g || giftBusy) return;
    setGiftBusy(true);
    const note = giftNote.trim();
    const res = await fetch("/api/gift", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ characterId: character.id, giftId: id, note: note || undefined }) });
    const data = await res.json().catch(() => ({}));
    setGiftBusy(false);
    if (!res.ok) return setError(data.error ?? "보내지 못했어요.");
    setPanel(null);
    setGiftPick(null);
    setGiftNote("");
    refresh();
    post({ role: "user", content: `${g.emoji} ${g.name} 선물${note ? `
"${note}"` : ""}`, at: Date.now() });
  }

  // 약속한 날: 채팅방 맨 위의 '데이트하러 가기'
  const todayDate = player?.dates?.find((d) => d.charId === character.id && d.status === "accepted" && d.date === todayKST()) ?? null;
  const [goingDate, setGoingDate] = useState(false);
  async function goDate(id: string) {
    setGoingDate(true);
    const res = await fetch("/api/date/go", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    const d = await res.json().catch(() => ({}));
    setGoingDate(false);
    if (!res.ok || d.error) return setError(d.error ?? "데이트를 진행하지 못했어요.");
    setToast(`${character.name}님과 데이트했어요`);
    refresh();
  }

  async function askDate(place: string) {
    setPanel(null);
    const res = await fetch("/api/date", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ characterId: character.id, days: dateDays, place }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "보내지 못했어요.");
    const when = DATE_DAYS.find(([d]) => d === dateDays)?.[1] ?? "";
    post({ role: "user", content: `${when} ${place} 갈래?`, at: Date.now() });
  }

  /** 내 사진 보내기 (얼굴·일상 등, 사진만 100MB까지). 올린 뒤 메시지로 붙이고 답장 계획에 넣는다 */
  const photoInput = useRef<HTMLInputElement>(null);
  const [sendingPhoto, setSendingPhoto] = useState(false);
  async function sendMyPhoto(f: File) {
    if (!f.type.startsWith("image/")) return setError("사진만 보낼 수 있어요.");
    if (f.size > 100 * 1024 * 1024) return setError("100MB 이하 사진만 보낼 수 있어요.");
    setError(null);
    setSendingPhoto(true);
    try {
      const form = new FormData();
      form.set("file", f);
      const res = await fetch(`/api/dm/${character.id}/photo`, { method: "POST", body: form });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return setError(d.error ?? "사진을 보내지 못했어요.");
      post({ role: "user", content: "", image: d.url, imageNote: d.note || undefined, at: Date.now() });
    } catch {
      setError("사진을 보내지 못했어요. 다시 해 주세요.");
    } finally {
      setSendingPhoto(false);
    }
  }

  // 보낼 사진: 고르면 입력창 위에 미리보기로 두고, 보내기를 눌러야 보낸다
  const [pickedPhoto, setPickedPhoto] = useState<{ file: File; url: string } | null>(null);
  useEffect(() => () => {
    if (pickedPhoto) URL.revokeObjectURL(pickedPhoto.url);
  }, [pickedPhoto]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (pickedPhoto) {
      const f = pickedPhoto.file;
      setPickedPhoto(null);
      await sendMyPhoto(f);
    }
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
            </div>
          </Link>
          {player && player.follows[character.id]?.status !== "mutual" && (
            <button type="button" onClick={followBack} disabled={following} className="h-8 shrink-0 rounded-lg bg-brand px-3 text-xs font-semibold text-white disabled:opacity-50">
              {following ? "요청 중…" : "인스타 맞팔하기"}
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 overflow-y-auto" aria-live="polite" aria-busy={replying}>
        {todayDate && (
          <div className="sticky top-0 z-10 mx-auto flex w-full max-w-2xl items-center gap-3 border-b border-line bg-ink px-4 py-3">
            <p className="min-w-0 flex-1 text-sm">
              오늘 <span className="font-semibold">{character.name}</span>님과 {todayDate.place} 약속이 있어요
            </p>
            <button type="button" onClick={() => goDate(todayDate.id)} disabled={goingDate} className="h-9 shrink-0 rounded-lg bg-brand px-3 text-sm font-semibold text-white disabled:opacity-50">
              {goingDate ? "데이트 중…" : "데이트하러 가기"}
            </button>
          </div>
        )}
        <div className="mx-auto w-full max-w-2xl px-3 pt-6 pb-4">
          <div className="mb-8 flex flex-col items-center text-center">
            <Avatar name={character.name} id={character.id} imageUrl={character.imageUrl} size={88} />
            <p className="mt-3 text-lg font-semibold">{character.name}</p>
            <p className="text-sm text-mist">다락</p>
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
                />
                </Fragment>
              );
            })}
            {(replying || pendingPhoto || serverPhoto) && (
              <li className="flex items-end gap-2">
                <Avatar name={character.name} id={character.id} imageUrl={character.imageUrl} size={28} />
                <div className="rounded-3xl bg-ink-raised px-4 py-3 text-sm text-mist">
                  {pendingPhoto ? `${pendingPhoto} 보내는 중…` : serverPhoto && !replying ? `${PHOTO_LABEL[serverPhoto.kind] ?? "사진"} ${serverPhoto.state === "validating" ? "고르는" : serverPhoto.state === "generating" ? "찍는" : "보내려는"} 중…` : <TypingDots />}
                </div>
              </li>
            )}
          </ol>
          {error && (
            <p role="alert" className="mt-4 text-center text-sm text-lamp-ink">
              {error}{" "}
              {plan && !replying && (
                <button type="button" onClick={() => receive()} className="font-semibold underline">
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
        {pickedPhoto && (
          <div className="mx-auto flex w-full max-w-2xl items-end gap-3 px-4 pt-3">
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- 보낼 사진 미리보기 */}
              <img src={pickedPhoto.url} alt="보낼 사진 미리보기" className="h-28 w-auto max-w-[60vw] rounded-2xl border border-line object-cover" />
              <button type="button" onClick={() => setPickedPhoto(null)} aria-label="사진 빼기" className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-ink text-sm text-paper shadow ring-1 ring-line">
                ✕
              </button>
            </div>
            <p className="pb-1 text-xs text-mist">보내기를 누르면 전송돼요</p>
          </div>
        )}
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
              <div className="space-y-3 pb-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold">{character.name}님에게 선물하기</span>
                  <span className="text-mist">
                    잔고 <b className="text-paper">{(player?.money ?? 0).toLocaleString("ko-KR")}만 원</b>
                  </span>
                </div>
                <div className="no-scrollbar flex gap-1.5 overflow-x-auto" role="tablist" aria-label="선물 종류">
                  {GIFT_CATEGORIES.map((cat) => (
                    <button key={cat} type="button" role="tab" aria-selected={giftCat === cat} onClick={() => setGiftCat(cat)} className={`shrink-0 rounded-full border px-3 py-1 text-sm ${giftCat === cat ? "border-paper font-semibold" : "border-line text-mist"}`}>
                      {cat}
                    </button>
                  ))}
                </div>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {GIFTS.filter((g) => g.category === giftCat).map((g) => {
                    const poor = (player?.money ?? 0) < g.price;
                    return (
                      <li key={g.id}>
                        <button type="button" onClick={() => setGiftPick(g.id)} disabled={poor} aria-pressed={giftPick === g.id} className={`w-full rounded-xl border px-3 py-2 text-left text-sm disabled:opacity-40 ${giftPick === g.id ? "border-paper bg-ink-raised" : "border-line"}`}>
                          <span className="text-xl" aria-hidden>{g.emoji}</span>
                          <span className="block font-medium">{g.name}</span>
                          <span className="block text-xs text-mist">{g.desc}</span>
                          <span className="mt-0.5 block text-xs font-semibold">{poor ? "잔고 부족" : `${g.price.toLocaleString("ko-KR")}만 원`}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {giftPick && (
                  <div className="flex items-center gap-2">
                    <input value={giftNote} onChange={(e) => setGiftNote(e.target.value.slice(0, 100))} placeholder="카드 메시지 (선택)" aria-label="카드 메시지" className="min-h-10 flex-1 rounded-xl border border-line bg-ink px-3 text-sm focus:outline-none" />
                    <button type="button" onClick={() => giveGift(giftPick)} disabled={giftBusy} className="h-10 shrink-0 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
                      {giftBusy ? "보내는 중…" : `${GIFTS.find((g) => g.id === giftPick)?.price.toLocaleString("ko-KR")}만 원 보내기`}
                    </button>
                  </div>
                )}
              </div>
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
                  {[...DATE_PLACES, ...(player?.adultOk ? ADULT_DATE_PLACES : [])].map((pl) => (
                    <button key={pl} type="button" onClick={() => askDate(pl)} className="rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-40">
                      {(ADULT_DATE_PLACES as readonly string[]).includes(pl) ? `🔞 ${pl}` : pl}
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
          <button type="button" onClick={() => photoInput.current?.click()} disabled={sendingPhoto} aria-label="사진 보내기" className="grid size-11 shrink-0 place-items-center text-xl disabled:opacity-40">
            {sendingPhoto ? "⏳" : "📷"}
          </button>
          <input
            ref={photoInput}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (!f.type.startsWith("image/")) return setError("사진만 보낼 수 있어요.");
              if (f.size > 100 * 1024 * 1024) return setError("100MB 이하 사진만 보낼 수 있어요.");
              setError(null);
              setPickedPhoto({ file: f, url: URL.createObjectURL(f) });
            }}
          />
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
            {(input.trim() || pickedPhoto) && (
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
            <img src={m.image} alt={mine ? (m.content ? "답장한 스토리" : "내가 보낸 사진") : `${character.name}님이 보낸 사진`} className={`rounded-2xl object-cover ${m.content ? "w-28 opacity-80" : "w-60"}`} />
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
      {seen && <p className="mt-1 pr-1 text-right text-xs text-mist">읽음</p>}
    </li>
  );
}

/** 서버 기록으로 보낼 모양 */
function toLog(m: DmMessage) {
  return { id: m.id, role: m.role, content: m.content.slice(0, 4000), at: m.at, image: m.image?.slice(0, 300), imageNote: m.imageNote?.slice(0, 300), noReply: m.noReply };
}
