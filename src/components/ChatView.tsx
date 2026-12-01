"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { chatKey, removeFromIndex, touchIndex } from "@/lib/chatIndex";
import Avatar from "./Avatar";

type Msg = { role: "user" | "model"; content: string };
type Props = { character: { id: string; name: string; tagline: string; greeting: string; imageUrl: string | null } };

const MAX_LEN = 2000;

// 괄호 안 행동 묘사는 기울여서, 대사는 그대로
function Line({ text }: { text: string }) {
  const parts = text.split(/(\([^)]*\))/g).filter(Boolean);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("(") ? (
          <span key={i} className="italic text-mist">
            {p}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

export default function ChatView({ character }: Props) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(chatKey(character.id));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage는 클라이언트에서만 읽을 수 있음
      if (saved) setMessages(JSON.parse(saved));
    } catch {}
    setLoaded(true);
  }, [character.id]);

  useEffect(() => {
    if (!loaded || streaming || messages.length === 0) return;
    localStorage.setItem(chatKey(character.id), JSON.stringify(messages));
    touchIndex({
      id: character.id,
      name: character.name,
      imageUrl: character.imageUrl,
      last: messages[messages.length - 1].content.replace(/\([^)]*\)/g, "").trim().slice(0, 80),
      updatedAt: Date.now(),
    });
  }, [messages, loaded, streaming, character.id, character.name, character.imageUrl]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  async function send(history: Msg[]) {
    setError(null);
    setStreaming(true);
    setMessages([...history, { role: "model", content: "" }]);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let reply = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ characterId: character.id, messages: history }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "캐릭터가 답하지 못했어요. 다시 보내 주세요.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        reply += decoder.decode(value, { stream: true });
        setMessages([...history, { role: "model", content: reply }]);
      }
      if (!reply.trim()) throw new Error("캐릭터가 답하지 못했어요. 다시 보내 주세요.");
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setError(e instanceof Error ? e.message : "연결이 끊겼어요. 다시 보내 주세요.");
      }
      // 받은 부분이 있으면 남기고, 없으면 빈 답을 지운다
      setMessages(reply.trim() ? [...history, { role: "model", content: reply }] : history);
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || streaming) return;
    setInput("");
    send([...messages, { role: "user", content: text }]);
  }

  function regenerate() {
    const lastUser = messages.findLastIndex((m) => m.role === "user");
    if (lastUser < 0 || streaming) return;
    send(messages.slice(0, lastUser + 1));
  }

  function reset() {
    if (streaming) return;
    setMessages([]);
    setError(null);
    removeFromIndex(character.id);
  }

  const lastIsModel = messages.at(-1)?.role === "model";
  const lastUserMsg = messages.at(-1)?.role === "user";

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-line bg-ink/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 py-3 sm:px-5">
          <Link href={`/characters/${character.id}`} className="-ml-2 grid size-10 place-items-center text-mist hover:text-paper" aria-label="캐릭터 소개로">
            <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-none stroke-current" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
          </Link>
          <Avatar name={character.name} id={character.id} imageUrl={character.imageUrl} size={40} />
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-xl leading-tight">{character.name}</h1>
            <p className="truncate text-xs text-mist">{character.tagline}</p>
          </div>
          <button
            type="button"
            onClick={reset}
            disabled={streaming || messages.length === 0}
            className="text-sm text-mist hover:text-paper disabled:opacity-40"
          >
            처음부터
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-8" aria-live="polite" aria-busy={streaming}>
        <ol className="space-y-7">
          <li className="font-serif text-lg leading-[1.85]">
            <Line text={character.greeting} />
          </li>
          {messages.map((m, i) =>
            m.role === "user" ? (
              <li key={i} className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-ink-raised px-4 py-2.5 leading-relaxed">
                  {m.content}
                </p>
              </li>
            ) : (
              <li
                key={i}
                className={`whitespace-pre-wrap font-serif text-lg leading-[1.85] ${
                  streaming && i === messages.length - 1 ? "nib" : ""
                }`}
              >
                <Line text={m.content} />
              </li>
            ),
          )}
        </ol>

        {(error || (lastIsModel && !streaming) || (lastUserMsg && !streaming)) && (
          <div className="mt-6 flex flex-wrap items-center gap-4 text-sm">
            {error && <p className="text-lamp">{error}</p>}
            {!streaming && (lastIsModel || error) && (
              <button type="button" onClick={regenerate} className="text-mist underline-offset-4 hover:text-paper hover:underline">
                다시 답하게 하기
              </button>
            )}
          </div>
        )}
        <div ref={endRef} />
      </main>

      <form onSubmit={onSubmit} className="sticky bottom-0 border-t border-line bg-ink pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex w-full max-w-2xl items-end gap-2 px-4 py-3 sm:gap-3 sm:px-5">
          <label htmlFor="msg" className="sr-only">
            {character.name}에게 보낼 말
          </label>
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
            placeholder={`${character.name}에게 말 걸기`}
            className="max-h-40 min-h-11 flex-1 resize-none rounded-xl border border-line bg-ink-raised px-4 py-2.5 leading-relaxed placeholder:text-mist/70 focus:border-lamp focus:outline-none field-sizing-content"
          />
          {streaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="h-11 rounded-xl border border-line px-4 text-sm hover:border-paper"
            >
              멈추기
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="h-11 rounded-xl bg-lamp px-5 text-sm font-semibold text-ink disabled:opacity-40"
            >
              보내기
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
