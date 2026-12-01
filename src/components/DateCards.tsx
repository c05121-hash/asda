"use client";

import Link from "next/link";
import { useState } from "react";
import { usePlayer } from "./PlayerProvider";

/** 오늘 잡힌 데이트 약속 */
export default function DateCards({ today }: { today: string }) {
  const { player, refresh } = usePlayer();
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});
  const list = (player?.dates ?? []).filter((d) => d.date === today && (d.status === "accepted" || done[d.id]));
  if (!list.length) return null;

  async function go(id: string) {
    setBusy(id);
    const res = await fetch("/api/date/go", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok) setDone((m) => ({ ...m, [id]: j.delta > 0 ? `호감도 +${j.delta}` : "" }));
    await refresh();
    setBusy(null);
  }

  return (
    <ul className="mb-6 space-y-2">
      {list.map((d) => (
        <li key={d.id} className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {d.name ?? "약속"} · {d.place}
            </p>
            {done[d.id] !== undefined && <p className="text-sm text-mist">{done[d.id]}</p>}
          </div>
          {done[d.id] !== undefined ? (
            <Link href={`/dm/${d.charId}`} className="grid h-10 place-items-center rounded-xl border border-line px-4 text-sm font-semibold">
              메시지
            </Link>
          ) : (
            <button type="button" onClick={() => go(d.id)} disabled={busy === d.id} className="h-10 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
              만나러 가기
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
