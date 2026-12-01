"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { grayButton, primaryButton } from "./ProfileView";
import { usePlayer } from "./PlayerProvider";

// 팔로우 상태: 모름/met(만남) → requested(요청 보냄) 또는 바로 mutual(맞팔). DM은 누구에게나 보낼 수 있다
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
  const message = (
    <Link href={`/dm/${id}`} className={grayButton}>
      메시지
    </Link>
  );
  return (
    <>
      {status === "mutual" ? (
        <button type="button" onClick={() => (confirm ? follow("DELETE") : setConfirm(true))} disabled={busy} className={`${grayButton} ${dis}`}>
          {confirm ? "팔로우 취소하기" : "팔로잉"}
        </button>
      ) : status === "requested" ? (
        <button type="button" onClick={() => (confirm ? follow("DELETE") : setConfirm(true))} disabled={busy} className={`${grayButton} text-mist ${dis}`}>
          {confirm ? "요청 취소하기" : "요청됨"}
        </button>
      ) : (
        <button type="button" onClick={() => follow("POST")} disabled={busy} className={`${primaryButton} ${dis}`}>
          {status === "follower" || status === "request_in" ? "맞팔로우 하기" : "팔로우"}
        </button>
      )}
      {message}
      {error && (
        <p role="alert" className="fixed inset-x-0 bottom-20 z-40 mx-auto w-fit rounded-lg bg-paper px-4 py-2 text-sm text-ink shadow-lg">
          {error}
        </p>
      )}
    </>
  );
}

/** 안내 문구는 쓰지 않는다 (호환용) */
export function FollowHint(_props: { id: string; hint?: string }) {
  return null;
}
