"use client";

import Link from "next/link";
import { useState } from "react";
import { usePlayer } from "./PlayerProvider";

// 팔로우 상태: 모름(만난 적 없음) → met(만남) → requested(요청 보냄) → mutual(맞팔, DM 가능)
export default function FollowButton({ id, hint }: { id: string; hint?: string }) {
  const { player, refresh } = usePlayer();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!player) return <div className="h-10" />;
  const status = player.follows[id]?.status;

  async function follow(method: "POST" | "DELETE") {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/follow/${id}`, { method });
    if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "실패했어요.");
    await refresh();
    setBusy(false);
  }

  const btn = "grid h-10 flex-1 place-items-center rounded-lg text-sm font-semibold disabled:opacity-50";
  return (
    <div>
      <div className="flex gap-2">
        {status === "mutual" && (
          <>
            <button type="button" onClick={() => follow("DELETE")} disabled={busy} className={`${btn} bg-ink-raised`}>
              맞팔로우 중
            </button>
            <Link href={`/dm/${id}`} className={`${btn} bg-ink-raised`}>
              메시지
            </Link>
          </>
        )}
        {status === "requested" && (
          <button type="button" disabled className={`${btn} bg-ink-raised text-mist`}>
            요청됨
          </button>
        )}
        {(status === "follower" || status === "request_in") && (
          <>
            <button type="button" onClick={() => follow("POST")} disabled={busy} className={`${btn} bg-lamp text-ink`}>
              맞팔로우 하기
            </button>
            {status === "request_in" && (
              <Link href={`/dm/${id}`} className={`${btn} bg-ink-raised`}>
                받은 메시지
              </Link>
            )}
          </>
        )}
        {status === "met" && (
          <button type="button" onClick={() => follow("POST")} disabled={busy} className={`${btn} bg-lamp text-ink`}>
            팔로우
          </button>
        )}
        {!status && (
          <button type="button" disabled className={`${btn} border border-line text-mist`}>
            아직 만난 적 없음
          </button>
        )}
      </div>
      {!status && hint && <p className="mt-2 text-sm text-mist">{hint} 이벤트에서 먼저 만나야 팔로우할 수 있어요.</p>}
      {status === "requested" && <p className="mt-2 text-sm text-mist">이벤트에서 다시 만나 마음에 드는 행동을 하면 맞팔해 줘요.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-lamp">{error}</p>}
    </div>
  );
}
