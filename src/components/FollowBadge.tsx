"use client";

import { usePlayer } from "./PlayerProvider";

const LABEL = { met: "만난 적 있음", requested: "팔로우 요청함", mutual: "맞팔", follower: "나를 팔로우", request_in: "메시지 요청" } as const;

export default function FollowBadge({ id }: { id: string }) {
  const { player } = usePlayer();
  const s = player?.follows[id]?.status;
  if (!s) return null;
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] ${s === "mutual" ? "bg-brand text-white" : "border border-line text-mist"}`}>
      {LABEL[s]}
      {s === "mutual" && player ? ` · ${player.affinity[id] ?? 0}` : ""}
    </span>
  );
}
