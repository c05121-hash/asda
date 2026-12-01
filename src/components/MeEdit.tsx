"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import Avatar from "./Avatar";
import { usePlayer } from "./PlayerProvider";
import ProfileForm from "./ProfileForm";

/** 프로필 편집: 사진(얼굴상 분석), 공개 범위, 프로필 내용 */
export default function MeEdit() {
  const { player, refresh } = usePlayer();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);

  if (!player?.profile) return <p className="py-16 text-center text-mist">불러오는 중…</p>;
  const p = player;

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const form = new FormData();
    form.set("file", f);
    form.set("consent", consent ? "yes" : "no");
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
          {busy && <span className="absolute inset-0 grid place-items-center rounded-full bg-black/50 text-[11px] text-white">분석 중</span>}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{p.profile!.nickname}</p>
          <label className="mt-1 flex items-start gap-2 text-xs text-mist">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-px size-3.5 accent-[var(--color-brand)]" />
            <span>본인 얼굴 사진만 올릴게요. 얼굴상 분석(게임용 수치)에 쓰여요.</span>
          </label>
        </div>
        <input ref={photoRef} type="file" accept="image/*" className="sr-only" onChange={onPhoto} />
        <button
          type="button"
          onClick={() => photoRef.current?.click()}
          disabled={!consent || busy}
          className="h-8 shrink-0 rounded-lg bg-brand px-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          사진 변경
        </button>
      </section>
      {error && (
        <p role="alert" className="-mt-5 text-sm text-lamp-ink">
          {error}
        </p>
      )}

      <p className="border-b border-line pb-6 text-sm text-mist">
        공개·비공개 계정은{" "}
        <Link href="/settings" className="font-semibold text-paper underline underline-offset-4">
          설정
        </Link>
        에서 바꿔요.
      </p>

      <ProfileForm key={p.profile ? "loaded" : "empty"} submitLabel="저장" next="/me" />
    </div>
  );
}
