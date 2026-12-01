"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { usePlayer } from "./PlayerProvider";

const KEY = "darak:adult-ok";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn));
const read = () => localStorage.getItem(KEY) === "1";

// 샘플 단계의 자가 확인. 실제 서비스에서는 본인인증(성인 인증)으로 바꿔야 한다.
export default function AdultGate({ children }: { children: React.ReactNode }) {
  const local = useSyncExternalStore(subscribe, read, () => false);
  const { player, refresh } = usePlayer();
  // 계정에 19세 이상 확인이 켜져 있으면 확인 화면을 건너뛴다
  if (local || player?.adultOk) return <>{children}</>;
  return (
    <div className="mx-auto max-w-md px-6 py-24">
      <p className="font-serif text-3xl">19세 이상만 볼 수 있어요</p>
      <p className="mt-4 text-mist">이 캐릭터는 성인 대상 표현을 포함해요. 만 19세 이상인 경우에만 계속하세요.</p>
      <div className="mt-8 flex gap-3">
        <button
          type="button"
          onClick={async () => {
            localStorage.setItem(KEY, "1");
            listeners.forEach((l) => l());
            // 계정(서버)에도 저장
            await fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ adultOk: true }) }).catch(() => {});
            refresh();
          }}
          className="h-11 rounded-xl bg-brand px-5 font-semibold text-white"
        >
          만 19세 이상입니다
        </button>
        <Link href="/" className="grid h-11 place-items-center rounded-xl border border-line px-5">
          돌아가기
        </Link>
      </div>
    </div>
  );
}
