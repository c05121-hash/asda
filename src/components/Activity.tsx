"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Notice } from "@/lib/playerTypes";
import Avatar from "./Avatar";
import { HeartIcon } from "./icons";
import { usePlayer } from "./PlayerProvider";
import { agoLabel, profileHref } from "./PostCard";

export type PersonRef = { name: string; imageUrl: string | null };

const DAY = 86_400_000;

function Row({ n, who, now }: { n: Notice; who?: PersonRef; now: number }) {
  const { player, refresh } = usePlayer();
  const [busy, setBusy] = useState(false);
  const status = n.charId ? player?.follows[n.charId]?.status : undefined;

  async function followBack() {
    setBusy(true);
    await fetch(`/api/follow/${n.charId}`, { method: "POST" });
    await refresh();
    setBusy(false);
  }

  const alert = n.kind === "caught" || n.kind === "breakup";
  return (
    <li className={`flex items-center gap-3 px-4 py-2.5 md:px-0 ${n.read ? "" : "bg-lamp/10 md:-mx-3 md:rounded-lg md:px-3"}`}>
      {who && n.charId ? (
        <Link href={profileHref(n.charId)} className="shrink-0">
          <Avatar name={who.name} id={n.charId} imageUrl={who.imageUrl} size={44} />
        </Link>
      ) : (
        <span className={`grid size-11 shrink-0 place-items-center rounded-full ${alert ? "bg-lamp/25" : "bg-ink-raised"}`} aria-hidden>
          <HeartIcon className="size-5" filled={alert} />
        </span>
      )}
      <p className={`min-w-0 flex-1 text-sm leading-snug ${alert ? "text-lamp-ink" : ""}`}>
        {who && n.text.includes(who.name) ? (
          <>
            {n.text.slice(0, n.text.indexOf(who.name))}
            <span className="font-semibold">{who.name}</span>
            {n.text.slice(n.text.indexOf(who.name) + who.name.length)}
          </>
        ) : (
          n.text
        )}
        <span className="ml-1 text-mist">{agoLabel(n.at, now)}</span>
      </p>
      {n.charId && (status === "follower" || status === "request_in") && n.kind === "follow" ? (
        <button type="button" onClick={followBack} disabled={busy} className="h-8 shrink-0 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
          맞팔로우
        </button>
      ) : n.charId && status === "mutual" && n.kind === "follow" ? (
        <span className="h-8 shrink-0 rounded-lg bg-ink-raised px-4 text-sm leading-8 font-semibold">팔로잉</span>
      ) : n.kind === "dm" && n.charId ? (
        <Link href={`/dm/${n.charId}`} className="h-8 shrink-0 rounded-lg bg-ink-raised px-4 text-sm leading-8 font-semibold">
          보기
        </Link>
      ) : null}
    </li>
  );
}

/** 알림 화면: 오늘 / 이번 주 / 이전 */
export default function Activity({ people, now }: { people: Record<string, PersonRef>; now: number }) {
  const { player, refresh } = usePlayer();
  // 메시지(DM) 알림은 DM 탭에서 보이므로 알림 목록·배지에 넣지 않는다
  const unread = player?.notifications.filter((n) => !n.read && n.kind !== "dm").length ?? 0;

  // 화면을 열고 잠시 뒤 읽음 처리
  useEffect(() => {
    if (!unread) return;
    const t = setTimeout(() => {
      fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ readNotifications: true }) }).then(() => refresh());
    }, 3000);
    return () => clearTimeout(t);
  }, [unread, refresh]);

  if (!player) return <p className="py-16 text-center text-mist">불러오는 중…</p>;
  const list = player.notifications.filter((n) => n.kind !== "dm");
  if (list.length === 0)
    return (
      <div className="px-6 py-20 text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-full border-2 border-paper">
          <HeartIcon className="size-8" />
        </span>
        <p className="mt-4 font-semibold">아직 알림이 없어요</p>
        <p className="mt-1 text-sm text-mist">게시물이나 스토리를 올리면 좋아요와 팔로우가 여기 모여요.</p>
      </div>
    );

  const groups: [string, Notice[]][] = [
    ["오늘", list.filter((n) => now - n.at < DAY)],
    ["이번 주", list.filter((n) => now - n.at >= DAY && now - n.at < 7 * DAY)],
    ["이전", list.filter((n) => now - n.at >= 7 * DAY)],
  ];
  return (
    <>
      {groups
        .filter(([, l]) => l.length > 0)
        .map(([label, l]) => (
          <section key={label} className="border-b border-line py-3 last:border-0">
            <h2 className="px-4 pb-1 font-semibold md:px-0">{label}</h2>
            <ul>
              {l.slice(0, 40).map((n) => (
                <Row key={n.id} n={n} who={n.charId ? people[n.charId] : undefined} now={now} />
              ))}
            </ul>
          </section>
        ))}
    </>
  );
}
