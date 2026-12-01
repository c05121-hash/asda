"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { grayButton, primaryButton } from "./ProfileView";
import { usePlayer } from "./PlayerProvider";

// 팔로우 상태: 모름(만난 적 없음) → met(만남) → requested(요청 보냄) → mutual(맞팔, DM 가능)
// 프로필 머리의 버튼 줄에 들어간다 (버튼만 돌려준다)
export default function FollowButton({ id }: { id: string }) {
  const { player, refresh } = usePlayer();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 3000);
    return () => clearTimeout(t);
  }, [confirm]);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 3000);
    return () => clearTimeout(t);
  }, [error]);

  if (!player) return <span className={`${grayButton} animate-pulse text-transparent`}>팔로우</span>;
  const status = player.follows[id]?.status;

  async function follow(method: "POST" | "DELETE") {
    setBusy(true);
    setError(null);
    setConfirm(false);
    const res = await fetch(`/api/follow/${id}`, { method });
    if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "실패했어요.");
    await refresh();
    setBusy(false);
  }

  const dis = "disabled:opacity-50";
  return (
    <>
      {status === "mutual" && (
        <>
          <button type="button" onClick={() => (confirm ? follow("DELETE") : setConfirm(true))} disabled={busy} className={`${grayButton} ${dis}`}>
            {confirm ? "팔로우 취소하기" : "팔로잉"}
          </button>
          <Link href={`/dm/${id}`} className={grayButton}>
            메시지
          </Link>
        </>
      )}
      {status === "requested" && (
        <button type="button" disabled className={`${grayButton} text-mist`}>
          요청됨
        </button>
      )}
      {(status === "follower" || status === "request_in") && (
        <>
          <button type="button" onClick={() => follow("POST")} disabled={busy} className={`${primaryButton} ${dis}`}>
            맞팔로우 하기
          </button>
          {status === "request_in" && (
            <Link href={`/dm/${id}`} className={grayButton}>
              메시지
            </Link>
          )}
        </>
      )}
      {status === "met" && (
        <button type="button" onClick={() => follow("POST")} disabled={busy} className={`${primaryButton} ${dis}`}>
          팔로우
        </button>
      )}
      {!status && (
        <button type="button" disabled className={`${grayButton} text-mist`}>
          아직 만나지 못했어요
        </button>
      )}
      {error && (
        <p role="alert" className="fixed inset-x-0 bottom-20 z-40 mx-auto w-fit rounded-lg bg-paper px-4 py-2 text-sm text-ink shadow-lg">
          {error}
        </p>
      )}
    </>
  );
}

/** 팔로우 상태에 따라 버튼 아래 작은 안내 */
export function FollowHint({ id, hint }: { id: string; hint?: string }) {
  const { player } = usePlayer();
  if (!player) return null;
  const status = player.follows[id]?.status;
  if (!status) return <>{hint ? `${hint} 오늘의 이벤트에서 먼저 만나야 팔로우할 수 있어요.` : "오늘의 이벤트에서 먼저 만나야 팔로우할 수 있어요."}</>;
  if (status === "requested") return <>이벤트에서 다시 만나 마음에 드는 행동을 하면 맞팔해 줘요.</>;
  if (status === "request_in") return <>메시지 요청이 와 있어요. 답장하면 맞팔이 돼요.</>;
  return null;
}
