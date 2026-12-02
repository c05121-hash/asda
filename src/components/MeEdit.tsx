"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import Avatar from "./Avatar";
import { usePlayer } from "./PlayerProvider";
import ProfileForm from "./ProfileForm";

/** 프로필 편집: 프로필 사진(평가 없음), 프로필 내용. 얼굴 평가와 공개 범위는 설정에서 */
export default function MeEdit() {
  const { player, refresh } = usePlayer();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);

  if (!player?.profile) return <p className="py-16 text-center text-mist">불러오는 중…</p>;
  const p = player;

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const form = new FormData();
    form.set("file", f);
    form.set("mode", "avatar");
    setBusy(true);
    setError(null);
    const res = await fetch("/api/me/photo", { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "올리지 못했어요.");
    refresh();
  }

  return (
    <div className="space-y-8">
      <section className="flex items-center gap-4 rounded-2xl bg-ink-raised p-4">
        <span className="relative shrink-0">
          <Avatar name={p.profile!.nickname} id="me" imageUrl={p.avatarUrl} size={56} />
          {busy && <span className="absolute inset-0 grid place-items-center rounded-full bg-black/50 text-[11px] text-white">올리는 중</span>}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{p.profile!.nickname}</p>
          <p className="mt-0.5 text-xs text-mist">어떤 사진이든 프로필 사진으로 쓸 수 있어요. 얼굴 평가는 하지 않아요.</p>
        </div>
        <input ref={photoRef} type="file" accept="image/*" className="sr-only" onChange={onPhoto} />
        <button
          type="button"
          onClick={() => photoRef.current?.click()}
          disabled={busy}
          className="h-8 shrink-0 rounded-lg bg-brand px-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          사진 변경
        </button>
      </section>
      <SalaryField />
      {error && (
        <p role="alert" className="-mt-5 text-sm text-lamp-ink">
          {error}
        </p>
      )}


      <ProfileForm key={p.profile ? "loaded" : "empty"} submitLabel="저장" next="/me" />
    </div>
  );
}

/** 직장과 월급 (만 원). 취직했을 때 생긴 월급을 여기서 고칠 수 있다 */
function SalaryField() {
  const { player, refresh } = usePlayer();
  const job = player?.job;
  const [value, setValue] = useState<string>("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!job) return null;
  const current = value === "" ? String(job.salary) : value;

  async function save() {
    const n = Math.round(Number(current));
    if (!Number.isFinite(n) || n < 0) return setMsg("숫자로 적어 주세요.");
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobSalary: n }) });
    setBusy(false);
    if (!res.ok) return setMsg("저장하지 못했어요.");
    setValue("");
    setMsg("월급을 바꿨어요.");
    refresh();
  }

  return (
    <section className="rounded-2xl border border-line p-4">
      <p className="font-semibold">직장·월급</p>
      <p className="mt-0.5 text-sm text-mist">
        {job.company} · {job.title}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <label htmlFor="salary" className="sr-only">
          월급 (만 원)
        </label>
        <input id="salary" inputMode="numeric" value={current} onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))} className="h-10 w-32 rounded-lg border border-line bg-ink px-3 tabular-nums focus:border-paper focus:outline-none" />
        <span className="text-sm text-mist">만 원 / 월 (세전)</span>
        <button type="button" onClick={save} disabled={busy} className="ml-auto h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-40">
          {busy ? "저장 중…" : "저장"}
        </button>
      </div>
      {msg && <p className="mt-2 text-xs text-mist">{msg}</p>}
    </section>
  );
}
