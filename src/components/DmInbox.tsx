"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { lastDm, timeAgo, type DmMessage } from "@/lib/chatIndex";
import Avatar from "./Avatar";

export type InboxPerson = {
  id: string;
  name: string;
  imageUrl: string | null;
  status: "met" | "requested" | "mutual";
  since: number;
  greeting: string;
  affinity: number;
};

export default function DmInbox({ people }: { people: InboxPerson[] }) {
  const [last, setLast] = useState<Record<string, DmMessage | null>>({});
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- DM 기록은 브라우저에만 있다
    setLast(Object.fromEntries(people.map((p) => [p.id, lastDm(p.id)])));
  }, [people]);

  const mutual = people
    .filter((p) => p.status === "mutual")
    .sort((a, b) => (last[b.id]?.at ?? b.since) - (last[a.id]?.at ?? a.since));
  const pending = people.filter((p) => p.status !== "mutual");

  return (
    <>
      {mutual.length > 0 && (
        <ul className="mt-6 -mx-1">
          {mutual.map((p) => {
            const m = last[p.id];
            const preview = m ? (m.image && !m.content ? "사진을 보냈습니다." : m.content) : p.greeting;
            const unread = !m; // 아직 한 번도 열지 않은 대화
            return (
              <li key={p.id}>
                <Link href={`/dm/${p.id}`} className="flex items-center gap-3.5 rounded-xl px-1 py-2.5 hover:bg-ink-raised">
                  <Avatar name={p.name} id={p.id} imageUrl={p.imageUrl} size={56} />
                  <div className="min-w-0 flex-1">
                    <p className={unread ? "font-semibold" : ""}>{p.name}</p>
                    <p className={`truncate text-sm ${unread ? "text-paper" : "text-mist"}`}>
                      {m?.role === "user" ? "나: " : ""}
                      {preview}
                      <span className="text-mist"> · {timeAgo(m?.at ?? p.since)}</span>
                    </p>
                  </div>
                  {unread && <span className="size-2.5 rounded-full bg-lamp" aria-label="새 메시지" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {mutual.length === 0 && (
        <div className="mt-10 px-1">
          <p className="text-mist">아직 맞팔한 사람이 없어요. DM은 서로 팔로우한 사이에서만 보낼 수 있어요.</p>
          <Link href="/today" className="mt-5 inline-grid h-12 place-items-center rounded-xl bg-lamp px-6 font-semibold text-ink">
            오늘의 이벤트 하러 가기
          </Link>
        </div>
      )}

      {pending.length > 0 && (
        <section className="mt-12 px-1">
          <h2 className="text-sm text-mist">아직 맞팔 전</h2>
          <ul className="mt-3 space-y-1">
            {pending.map((p) => (
              <li key={p.id}>
                <Link href={`/characters/${p.id}`} className="flex items-center gap-3 rounded-xl py-2 hover:bg-ink-raised">
                  <Avatar name={p.name} id={p.id} imageUrl={p.imageUrl} size={44} className="opacity-70" />
                  <div className="min-w-0 flex-1">
                    <p>{p.name}</p>
                    <p className="text-sm text-mist">{p.status === "requested" ? "팔로우 요청 보냄 · 이벤트에서 다시 만나야 맞팔돼요" : "만난 적 있음 · 팔로우 요청을 보낼 수 있어요"}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
