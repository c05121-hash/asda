"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { lastDm, timeAgo, type DmMessage } from "@/lib/chatIndex";
import Avatar from "./Avatar";
import { EditIcon, SearchIcon } from "./icons";
import { usePlayer } from "./PlayerProvider";

export type InboxPerson = {
  id: string;
  name: string;
  handle: string;
  imageUrl: string | null;
  status: "met" | "requested" | "mutual" | "follower" | "request_in";
  since: number;
  /** 미리보기: 서버에 쌓인 새 DM이 있으면 그것, 아니면 첫 인사 */
  greeting: string;
  affinity: number;
  /** 서버에 쌓인 안 읽은 DM 수 */
  unread: number;
  partner: boolean;
};

function Row({ p, m, request }: { p: InboxPerson; m: DmMessage | null | undefined; request?: boolean }) {
  const active = usePathname() === `/dm/${p.id}`;
  // 새로 온 DM이 있거나, 아직 열어 보지 않은 메시지 요청일 때만 (내가 보낸 뒤 상대 답을 기다리는 동안은 표시하지 않는다)
  const unread = p.unread > 0 || (request && !m);
  const preview = request || p.unread > 0 ? p.greeting : m ? (m.image && !m.content ? "사진을 보냈어요." : m.content) : p.greeting;
  return (
    <li>
      <Link href={`/dm/${p.id}`} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 px-4 py-2 hover:bg-ink-raised md:px-6 ${active ? "bg-ink-raised" : ""}`}>
        <Avatar name={p.name} id={p.id} imageUrl={p.imageUrl} size={56} />
        <div className="min-w-0 flex-1">
          <p className={`truncate text-sm ${unread ? "font-semibold" : ""}`}>
            {p.name}
            {p.partner && <span className="ml-1.5 text-xs font-normal text-lamp-ink">연인</span>}
          </p>
          <p className={`flex text-sm ${unread ? "font-semibold text-paper" : "text-mist"}`}>
            <span className="truncate">
              {m?.role === "user" && !p.unread && !request ? "나: " : ""}
              {preview}
            </span>
            {(m?.at || p.since) > 0 && <span className="shrink-0 font-normal text-mist">&nbsp;· {timeAgo(m?.at || p.since)}</span>}
          </p>
        </div>
        {unread && <span className="size-2 shrink-0 rounded-full bg-brand" aria-label="새 메시지" />}
      </Link>
    </li>
  );
}

export default function DmInbox({ people }: { people: InboxPerson[] }) {
  const { player } = usePlayer();
  const [last, setLast] = useState<Record<string, DmMessage | null>>({});
  const [tab, setTab] = useState<"main" | "requests">("main");
  const [q, setQ] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- DM 기록은 브라우저에만 있다
    setLast(Object.fromEntries(people.map((p) => [p.id, lastDm(p.id)])));
  }, [people]);

  const match = (p: InboxPerson) => !q.trim() || p.name.includes(q.trim()) || p.handle.includes(q.trim().toLowerCase());
  // 맞팔이 끊겨도(헤어짐·언팔) 주고받은 대화나 안 읽은 DM이 있으면 메시지 목록에 남긴다
  const talked = (p: InboxPerson) => p.status === "mutual" || (p.status !== "request_in" && (!!last[p.id] || (player?.inboxCount?.[p.id] ?? 0) > 0));
  const mutual = people
    .filter((p) => talked(p) && match(p))
    .sort((a, b) => (last[b.id]?.at ?? b.since) - (last[a.id]?.at ?? a.since));
  const requests = people.filter((p) => p.status === "request_in" && match(p));
  const pending = people.filter((p) => !talked(p) && p.status !== "request_in" && match(p));

  return (
    <>
      <header className="sticky top-0 z-20 bg-ink">
        <div className="flex h-12 items-center justify-between px-4 md:h-16 md:px-6">
          <h1 className="truncate text-xl font-bold">{player?.profile?.nickname ?? "메시지"}</h1>
          <Link href="/today" aria-label="새 사람 만나기" className="grid size-10 place-items-center">
            <EditIcon className="size-6" />
          </Link>
        </div>
        <div className="px-4 pb-2 md:px-6">
          <label className="flex h-9 items-center gap-2 rounded-lg bg-ink-raised px-3 text-mist">
            <SearchIcon className="size-4" />
            <span className="sr-only">대화 검색</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="검색" className="min-w-0 flex-1 bg-transparent text-sm text-paper placeholder:text-mist focus:outline-none" />
          </label>
        </div>
        <div role="tablist" className="flex gap-6 border-b border-line px-4 md:px-6">
          {(
            [
              ["main", "메시지"],
              ["requests", requests.length ? `요청 ${requests.length}` : "요청"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={tab === v}
              onClick={() => setTab(v)}
              className={`-mb-px h-10 border-b-2 text-sm font-semibold ${tab === v ? "border-paper" : "border-transparent text-mist"}`}
            >
              {label}
            </button>
          ))}
          <Link href="/openchat" className="-mb-px flex h-10 items-center border-b-2 border-transparent text-sm font-semibold text-mist">
            익명 오픈채팅
          </Link>
        </div>
      </header>

      {tab === "requests" ? (
        requests.length === 0 ? (
          <p className="px-6 py-16 text-center text-sm text-mist">받은 메시지 요청이 없어요.</p>
        ) : (
          <>
            <ul className="py-1">
              {requests.map((p) => (
                <Row key={p.id} p={p} m={last[p.id]} request />
              ))}
            </ul>
          </>
        )
      ) : (
        <>
          {mutual.length > 0 ? (
            <ul className="py-2">
              {mutual.map((p) => (
                <Row key={p.id} p={p} m={last[p.id]} />
              ))}
            </ul>
          ) : (
            <div className="px-6 py-14 text-center">
              <p className="text-lg font-semibold">아직 대화가 없어요</p>
              <p className="mt-1 text-sm text-mist">DM은 서로 팔로우한 사이에서만 보낼 수 있어요.</p>
              <Link href="/today" className="mt-4 inline-grid h-8 place-items-center rounded-lg bg-brand px-4 text-sm font-semibold text-white">
                오늘의 이벤트 하러 가기
              </Link>
            </div>
          )}

          {pending.length > 0 && (
            <section className="border-t border-line pt-3 pb-6">
              <h2 className="px-4 text-sm font-semibold md:px-6">아직 맞팔 전</h2>
              <ul className="mt-1">
                {pending.map((p) => (
                  <li key={p.id}>
                    <Link href={`/characters/${p.id}`} className="flex items-center gap-3 px-4 py-2 hover:bg-ink-raised md:px-6">
                      <Avatar name={p.name} id={p.id} imageUrl={p.imageUrl} size={44} className="opacity-70" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">{p.name}</p>
                        <p className="truncate text-xs text-mist">
                          {p.status === "requested"
                            ? "팔로우 요청 보냄 · 이벤트에서 다시 만나야 맞팔돼요"
                            : p.status === "follower"
                              ? "나를 팔로우해요 · 맞팔하면 DM을 보낼 수 있어요"
                              : "만난 적 있음 · 팔로우 요청을 보낼 수 있어요"}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
