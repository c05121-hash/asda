"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readIndex, type ChatMeta } from "@/lib/chatIndex";
import Avatar from "./Avatar";

function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  if (m < 60 * 24) return `${Math.round(m / 60)}시간 전`;
  return new Date(t).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
}

export default function ChatList() {
  const [list, setList] = useState<ChatMeta[] | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage는 클라이언트에서만 읽을 수 있음
  useEffect(() => setList(readIndex()), []);

  if (list === null) return null;
  if (list.length === 0)
    return (
      <div className="border-t border-line pt-10">
        <p className="text-mist">아직 나눈 대화가 없어요.</p>
        <Link href="/" className="mt-5 inline-grid h-12 place-items-center rounded-xl bg-lamp px-6 font-semibold text-ink">
          캐릭터 둘러보기
        </Link>
      </div>
    );

  return (
    <ul className="border-t border-line">
      {list.map((m) => (
        <li key={m.id} className="border-b border-line">
          <Link href={`/chat/${m.id}`} className="group flex items-center gap-4 py-4">
            <Avatar name={m.name} id={m.id} imageUrl={m.imageUrl} size={48} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-serif text-lg group-hover:text-lamp">{m.name}</span>
                <span className="shrink-0 text-xs text-mist">{ago(m.updatedAt)}</span>
              </div>
              <p className="truncate text-sm text-mist">{m.last}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
