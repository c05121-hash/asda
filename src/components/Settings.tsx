"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FACE_TYPES } from "@/lib/compat";
import { looksTier } from "@/lib/looksTier";
import Avatar from "./Avatar";
import { ChartIcon, ChevronLeftIcon, EditIcon, HeartIcon, LockIcon, SearchIcon } from "./icons";
import { usePlayer } from "./PlayerProvider";

const ADULT_KEY = "darak:adult-ok";

function Switch({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-brand" : "bg-line"}`}
    >
      <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-[left] ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b-4 border-ink-raised py-2 last:border-0">
      <h2 className="px-4 pt-2 pb-1 text-sm font-semibold text-mist">{title}</h2>
      {children}
    </section>
  );
}

function Row({ href, icon, label, sub }: { href: string; icon: React.ReactNode; label: string; sub?: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3 hover:bg-ink-raised">
      <span className="grid size-6 place-items-center">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block">{label}</span>
        {sub && <span className="block truncate text-xs text-mist">{sub}</span>}
      </span>
      <ChevronLeftIcon className="size-4 rotate-180 text-mist" />
    </Link>
  );
}

/** 내 얼굴 평가: 사진 분석으로 매겨진 외모 점수와 단계 */
export function FaceScore({ compact = false }: { compact?: boolean }) {
  const { player } = usePlayer();
  if (!player?.profile) return null;
  const face = player.face;
  if (!face) {
    return (
      <div className="flex items-center gap-4 px-4 py-4">
        <Avatar name={player.profile.nickname} id="me" imageUrl={player.avatarUrl} size={56} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">아직 얼굴 평가 전이에요</p>
          <p className="text-sm text-mist">실제 내 얼굴 사진을 올리면 외모 점수와 얼굴상이 나와요.</p>
        </div>
      </div>
    );
  }
  const score = Math.round(face.looks);
  const tier = looksTier(score, player.profile.gender);
  const top = FACE_TYPES.slice()
    .sort((a, b) => face.types[b] - face.types[a])
    .slice(0, 2);
  return (
    <div className="px-4 py-4">
      <div className="flex items-center gap-4">
        <Avatar name={player.profile.nickname} id="me" imageUrl={player.avatarUrl} size={compact ? 48 : 64} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-mist">내 외모 점수</p>
          <p className="flex items-baseline gap-2">
            <span className="text-4xl leading-none font-bold tabular-nums">{score}</span>
            <span className="text-sm text-mist">/ 100</span>
            <span className={`ml-1 rounded-full px-2.5 py-0.5 text-sm font-semibold ${tier.band === "high" ? "bg-lamp text-black" : tier.band === "mid" ? "bg-brand text-white" : "bg-ink-raised"}`}>{tier.label}</span>
          </p>
        </div>
      </div>
      <div className="mt-3 h-2 rounded-full bg-ink-raised" aria-hidden>
        <div className="h-full rounded-full bg-lamp" style={{ width: `${score}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-mist" aria-hidden>
        <span>평범</span>
        <span>평타 45</span>
        <span>{tier.band === "high" ? tier.label : "예쁨·잘생김"} 75</span>
      </div>
      <p className="mt-3 text-sm">
        <span className="font-semibold">{top.join(" + ")}</span>
        <span className="text-mist"> · {face.summary}</span>
      </p>
      {!compact && <p className="mt-1 text-sm text-mist">{tier.desc}</p>}
    </div>
  );
}

/** 얼굴 평가용 사진 올리기: 실제 사람 얼굴 사진만 평가한다 */
function FaceUpload() {
  const { player, refresh } = usePlayer();
  const [consent, setConsent] = useState(false);
  const [asAvatar, setAsAvatar] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const pick = useRef<HTMLInputElement>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const form = new FormData();
    form.set("file", f);
    form.set("mode", "face");
    form.set("consent", "yes");
    form.set("useAsAvatar", asAvatar ? "yes" : "no");
    setBusy(true);
    setNote(null);
    const res = await fetch("/api/me/photo", { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setNote({ ok: false, text: data.error ?? "평가하지 못했어요." });
    await refresh();
    setNote({ ok: true, text: `평가했어요. 외모 점수 ${Math.round(data.face.looks)}점이에요.` });
  }

  return (
    <div className="px-4 pb-4">
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
        <span>본인 얼굴이 나온 실제 사진만 올릴게요. 게임용 외모 점수와 얼굴상 분석에 쓰여요.</span>
      </label>
      <label className="mt-2 flex items-start gap-2 text-sm text-mist">
        <input type="checkbox" checked={asAvatar} onChange={(e) => setAsAvatar(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
        <span>이 사진을 프로필 사진으로도 쓰기</span>
      </label>
      <input ref={pick} type="file" accept="image/*" className="sr-only" onChange={onFile} />
      <button
        type="button"
        onClick={() => pick.current?.click()}
        disabled={!consent || busy}
        className="mt-3 h-10 w-full rounded-lg bg-brand text-sm font-semibold text-white disabled:opacity-40"
      >
        {busy ? "얼굴 분석 중… (10초 정도)" : player?.face ? "새 사진으로 다시 평가받기" : "얼굴 사진 올리고 평가받기"}
      </button>
      <p className="mt-2 text-xs text-mist">그림, 캐릭터, 기본 이미지, 여러 명이 나온 사진은 평가하지 않아요. 사진 분석 결과는 게임 안에서만 쓰는 추정치예요.</p>
      {note && (
        <p role={note.ok ? "status" : "alert"} className={`mt-2 text-sm ${note.ok ? "font-semibold" : "text-lamp-ink"}`}>
          {note.text}
        </p>
      )}
    </div>
  );
}

/** 설정: 공개 범위, 성인 콘텐츠, 내 얼굴 평가, 바로가기 */
export default function Settings() {
  const { player, refresh } = usePlayer();
  const [adult, setAdult] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저에만 저장된 값
    setAdult(localStorage.getItem(ADULT_KEY) === "1" || Boolean(player?.adult));
  }, [player?.adult]);

  if (!player?.profile) return <p className="py-16 text-center text-mist">불러오는 중…</p>;
  const p = player;

  async function togglePublic() {
    setSaving(true);
    await fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isPublic: !p.isPublic }) });
    await refresh();
    setSaving(false);
  }

  async function toggleAdult() {
    if (adult) localStorage.removeItem(ADULT_KEY);
    else localStorage.setItem(ADULT_KEY, "1");
    setAdult(!adult);
    // 서버에도 저장한다 (모텔 데이트 같은 성인 전용 기능은 서버에서 확인)
    await fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ adult: !adult }) });
    await refresh();
  }

  return (
    <>
      <Group title="내 얼굴 평가">
        <FaceScore />
        <FaceUpload />
        <Row href="/me/status" icon={<ChartIcon className="size-5" />} label="얼굴상·이목구비·수준 자세히 보기" />
      </Group>

      <Group title="계정 공개 범위">
        <div className="flex items-start gap-3 px-4 py-3">
          <LockIcon className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p>비공개 계정</p>
            <p className="mt-0.5 text-sm text-mist">
              {p.isPublic
                ? "지금은 공개예요. 모르는 사람도 게시물을 보고, 외모 점수가 높을수록 좋아요·팔로우·먼저 오는 DM이 많아져요."
                : "지금은 비공개예요. 맞팔한 사람만 게시물을 보고, 모르는 사람의 팔로우와 DM이 거의 오지 않아요."}
            </p>
          </div>
          <span className={saving ? "opacity-50" : ""}>
            <Switch on={!p.isPublic} onToggle={togglePublic} label="비공개 계정" />
          </span>
        </div>
      </Group>

      <Group title="콘텐츠">
        <div className="flex items-start gap-3 px-4 py-3">
          <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded border border-paper text-[10px] font-bold">19</span>
          <div className="min-w-0 flex-1">
            <p>성인 전용 콘텐츠</p>
            <p className="mt-0.5 text-sm text-mist">만 19세 이상만 켜 주세요. 19+ 캐릭터와 모텔 데이트가 열려요. 끄면 19+ 프로필과 대화를 열 때 다시 확인해요.</p>
          </div>
          <Switch on={adult} onToggle={toggleAdult} label="성인 전용 콘텐츠" />
        </div>
      </Group>

      <Group title="내 계정">
        <Row href="/me/edit" icon={<EditIcon className="size-5" />} label="프로필 편집" sub="사진, 닉네임, 재력·학력·직업" />
        <Row href="/activity" icon={<HeartIcon className="size-5" />} label="알림" />
        <Row href="/search" icon={<SearchIcon className="size-5" />} label="누리 검색" sub="취직, 투자, 여행·숙박 예약, 기부" />
      </Group>

    </>
  );
}
