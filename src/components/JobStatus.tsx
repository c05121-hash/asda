"use client";

import Link from "next/link";
import { usePlayer } from "./PlayerProvider";

/** 상태창: 직업·월급·잔고를 한눈에 (취직하면 바로 바뀐다) */
export default function JobStatus() {
  const { player } = usePlayer();
  if (!player?.profile) return null;
  const job = player.job;
  const won = (n: number) => `${n.toLocaleString("ko-KR")}만 원`;
  return (
    <Link href="/me/status" className="mx-3 mb-3 flex items-center gap-3 rounded-2xl border border-line px-4 py-3 text-sm md:mx-0" aria-label="내 상태 자세히 보기">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{job ? `${job.company} · ${job.title}` : player.profile.job || "무직"}</span>
        <span className="block text-xs text-mist">{job ? `월급 ${won(job.salary)} (하루 ${won(Math.round(job.salary / 30))}씩 들어와요)` : "포털 '채용'에서 지원할 수 있어요"}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-xs text-mist">잔고</span>
        <span className="block font-semibold">{player.money == null ? "-" : won(player.money)}</span>
      </span>
    </Link>
  );
}
