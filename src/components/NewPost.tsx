"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Avatar from "./Avatar";
import { CameraIcon } from "./icons";
import { usePlayer } from "./PlayerProvider";

/** 게시물·스토리 올리기: 사진 고르기 → 미리보기 → 문구 → 공유 */
export default function NewPost({ initialKind }: { initialKind: "post" | "story" }) {
  const { player, refresh } = usePlayer();
  const router = useRouter();
  const [kind, setKind] = useState(initialKind);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  const MAX_BYTES = 100 * 1024 * 1024;

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 고른 파일의 미리보기 주소
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function share() {
    if (!file) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set("file", file);
    form.set("caption", caption);
    form.set("kind", kind);
    const res = await fetch("/api/me/posts", { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      return setError(data.error ?? "올리지 못했어요.");
    }
    await refresh();
    router.push(kind === "post" ? "/me" : "/");
  }

  return (
    <div>
      <div role="tablist" aria-label="올릴 곳" className="flex border-b border-line">
        {(
          [
            ["post", "게시물"],
            ["story", "스토리"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={kind === v}
            onClick={() => setKind(v)}
            className={`h-11 flex-1 border-b-2 text-sm font-semibold ${kind === v ? "border-paper" : "border-transparent text-mist"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <input
        ref={pick}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          // 게시물·스토리에는 사진만, 100MB까지
          if (!f.type.startsWith("image/")) return setError("사진만 올릴 수 있어요. (영상·다른 파일은 안 돼요)");
          if (f.size > MAX_BYTES) return setError("100MB 이하 사진만 올릴 수 있어요.");
          setError(null);
          setFile(f);
        }}
      />
      <button
        type="button"
        onClick={() => pick.current?.click()}
        className={`relative mx-auto mt-4 block w-full overflow-hidden bg-ink-raised ${kind === "story" ? "aspect-[9/16] max-w-[320px] rounded-xl" : "aspect-[4/5] max-w-[468px] md:rounded-sm"}`}
        aria-label={file ? "다른 사진 고르기" : "사진 고르기"}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="고른 사진 미리보기" className="h-full w-full object-cover" />
        ) : (
          <span className="absolute inset-0 grid place-content-center justify-items-center gap-3 text-mist">
            <CameraIcon className="size-14 text-paper" />
            <span className="text-lg text-paper">사진을 골라 주세요</span>
            <span className="h-8 rounded-lg bg-brand px-4 text-sm leading-8 font-semibold text-white">컴퓨터에서 선택</span>
          </span>
        )}
      </button>

      <div className="mx-auto mt-4 flex max-w-[468px] items-start gap-3 px-4 md:px-0">
        <Avatar name={player?.profile?.nickname ?? "나"} id="me" imageUrl={player?.avatarUrl} size={32} />
        <label htmlFor="caption" className="sr-only">
          문구
        </label>
        <textarea
          id="caption"
          value={caption}
          maxLength={300}
          rows={3}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={kind === "post" ? "문구를 입력하세요…" : "스토리에 한마디 (선택)"}
          className="min-w-0 flex-1 resize-none bg-transparent text-sm placeholder:text-mist focus:outline-none"
        />
      </div>
      <p className="mx-auto max-w-[468px] px-4 text-right text-xs text-mist md:px-0">{caption.length}/300</p>

      <div className="mx-auto mt-4 max-w-[468px] px-4 md:px-0">
        {error && (
          <p role="alert" className="mb-2 text-sm text-lamp-ink">
            {error}
          </p>
        )}
        <button type="button" onClick={share} disabled={!file || busy} className="h-11 w-full rounded-lg bg-brand font-semibold text-white disabled:opacity-40">
          {busy ? "올리는 중…" : kind === "post" ? "공유하기" : "내 스토리에 올리기"}
        </button>
      </div>
    </div>
  );
}
