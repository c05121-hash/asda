"use client";

import Link from "next/link";
import { usePlayer } from "./PlayerProvider";
import { TodayIcon } from "./icons";

/** 홈 맨 위: 오늘의 이벤트로 가는 한 줄 */
export default function TodayStrip({ date, label }: { date: string; label: string }) {
  const { player } = usePlayer();
  const day = player?.days[date];
  const text = !day ? "오늘 어디로 나가 볼까요? 새로운 사람을 만날 수 있어요." : day.chosen === undefined ? `${day.encounter.title} · 아직 선택하지 않았어요` : `${day.encounter.title} · 끝났어요`;
  return (
    <Link href="/today" className="mx-3 flex items-center gap-3 rounded-xl border border-line px-4 py-3 md:mx-0">
      <TodayIcon className="size-6 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">오늘의 이벤트 · {label}</span>
        <span className="block truncate text-sm text-mist">{text}</span>
      </span>
      <span className="shrink-0 text-sm font-semibold text-lamp-ink">{!day ? "시작" : day.chosen === undefined ? "이어서" : "보기"}</span>
    </Link>
  );
}
