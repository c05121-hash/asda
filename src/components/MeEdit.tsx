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
      {error && (
        <p role="alert" className="-mt-5 text-sm text-lamp-ink">
          {error}
        </p>
      )}

      <p className="border-b border-line pb-6 text-sm text-mist">
        얼굴 평가와 공개·비공개 계정은{" "}
        <Link href="/settings" className="font-semibold text-paper underline underline-offset-4">
          설정
        </Link>
        에서 해요.
      </p>

      <ProfileForm key={p.profile ? "loaded" : "empty"} submitLabel="저장" next="/me" />
    </div>
  );
}
