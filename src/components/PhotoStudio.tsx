"use client";

import { useEffect, useState } from "react";
import Avatar from "./Avatar";

type Char = { id: string; name: string; handle: string; imageUrl: string | null };
type Shot = { url: string; character: string; kind: string; scene: string; at: number };

const KINDS = [
  ["selfie", "셀카"],
  ["mirror", "거울 셀카"],
  ["ootd_full", "전신 OOTD"],
  ["friend", "친구가 찍어 준 사진"],
  ["daily", "일상 (얼굴 없이)"],
  ["night", "밤 사진"],
  ["story", "스토리"],
] as const;
const KEY = "darak:studio";

/** 사진 만들기: 캐릭터·사진 종류·장면을 골라 한 장씩 찍는다 */
export default function PhotoStudio({ characters }: { characters: Char[] }) {
  const [charId, setCharId] = useState(characters[0]?.id ?? "");
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("selfie");
  const [scene, setScene] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 이 기기에서 만든 사진 목록
      setShots(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
    } catch {}
    fetch("/api/studio/photo")
      .then((r) => r.json())
      .then((d) => setRemaining(d.remaining ?? null))
      .catch(() => {});
  }, []);

  async function make(e: React.FormEvent) {
    e.preventDefault();
    if (!charId || !scene.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/studio/photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ characterId: charId, kind, scene }),
        signal: AbortSignal.timeout(6 * 60_000),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return setError(d.error ?? "사진을 만들지 못했어요.");
      if (typeof d.remaining === "number") setRemaining(d.remaining);
      const c = characters.find((x) => x.id === charId);
      const next = [{ url: d.url, character: c?.name ?? "", kind: KINDS.find(([k]) => k === kind)?.[1] ?? kind, scene, at: Date.now() }, ...shots].slice(0, 60);
      setShots(next);
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      setError("너무 오래 걸리거나 연결이 끊겼어요. 다시 해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  if (!characters.length) {
    return <p className="py-16 text-center text-sm text-mist">내가 만든 캐릭터나 맞팔인 사람이 있어야 사진을 만들 수 있어요.</p>;
  }

  const field = "w-full rounded-xl border border-line bg-ink-raised px-4 py-3 text-sm focus:border-paper focus:outline-none";
  return (
    <div className="space-y-6">
      <form onSubmit={make} className="space-y-4">
        <div>
          <p className="mb-2 text-sm font-medium">누구 사진?</p>
          <ul className="no-scrollbar flex gap-3 overflow-x-auto pb-1" role="radiogroup" aria-label="캐릭터">
            {characters.map((c) => (
              <li key={c.id}>
                <label className={`flex w-[68px] cursor-pointer flex-col items-center gap-1 rounded-xl p-1 ${charId === c.id ? "bg-ink-raised" : ""}`}>
                  <input type="radio" name="char" className="sr-only" checked={charId === c.id} onChange={() => setCharId(c.id)} />
                  <span className={`rounded-full p-[2px] ${charId === c.id ? "bg-brand" : "bg-transparent"}`}>
                    <Avatar name={c.name} id={c.id} imageUrl={c.imageUrl} size={56} />
                  </span>
                  <span className="w-full truncate text-center text-xs">{c.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <label htmlFor="kind" className="mb-2 block text-sm font-medium">
            사진 종류
          </label>
          <select id="kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={field}>
            {KINDS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="scene" className="mb-2 block text-sm font-medium">
            장면
          </label>
          <textarea id="scene" rows={3} maxLength={300} value={scene} onChange={(e) => setScene(e.target.value)} placeholder="예: 주말 오후 성수동 카페 창가에서 라떼 마시며" className={field} />
        </div>
        <button type="submit" disabled={busy || !scene.trim() || remaining === 0} className="h-12 w-full rounded-xl bg-brand font-semibold text-white disabled:opacity-50">
          {busy ? "찍는 중… (30초~2분)" : "사진 만들기"}
        </button>
        <p className="text-center text-xs text-mist">{remaining == null ? "" : `오늘 ${remaining}장 더 만들 수 있어요.`}</p>
        {error && (
          <p role="alert" className="text-center text-sm text-lamp-ink">
            {error}
          </p>
        )}
      </form>

      {shots.length > 0 && (
        <section aria-label="만든 사진">
          <h2 className="mb-3 text-sm font-semibold">만든 사진</h2>
          <ul className="grid grid-cols-2 gap-2">
            {shots.map((s) => (
              <li key={s.url} className="overflow-hidden rounded-xl border border-line">
                <a href={s.url} target="_blank" rel="noreferrer" download>
                  {/* eslint-disable-next-line @next/next/no-img-element -- 생성 이미지 */}
                  <img src={s.url} alt={`${s.character} ${s.kind}: ${s.scene}`} className="aspect-[3/4] w-full object-cover" loading="lazy" />
                </a>
                <p className="truncate px-2 py-1.5 text-xs text-mist">
                  {s.character} · {s.kind}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
