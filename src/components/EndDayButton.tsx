"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { usePlayer } from "./PlayerProvider";

/** 하루 끝내기: 날짜를 하루 넘기고 정산한다 */
export default function EndDayButton({ className = "" }: { className?: string }) {
  const { refresh } = usePlayer();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  async function endDay() {
    setBusy(true);
    const res = await fetch("/api/day/end", { method: "POST" });
    if (res.ok) {
      const j = (await res.json()) as { today: string; earned: number };
      const [, m, d] = j.today.split("-").map(Number);
      setToast(j.earned > 0 ? `${m}월 ${d}일 · +${j.earned.toLocaleString("ko-KR")}만 원` : `${m}월 ${d}일`);
      await refresh();
      router.refresh();
    }
    setBusy(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={endDay}
        disabled={busy}
        className={`h-8 shrink-0 rounded-lg bg-brand px-3 text-sm font-semibold text-white disabled:opacity-50 ${className}`}
      >
        하루 끝내기
      </button>
      {toast && (
        <p role="status" className="fixed inset-x-0 top-16 z-50 mx-auto w-fit rounded-lg bg-paper px-4 py-2 text-sm text-ink shadow-lg">
          {toast}
        </p>
      )}
    </>
  );
}
