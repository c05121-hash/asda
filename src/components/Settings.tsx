"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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
          <p className="text-sm text-mist">프로필 사진을 올리면 외모 점수와 얼굴상이 나와요.</p>
        </div>
        <Link href="/me/edit" className="h-8 shrink-0 rounded-lg bg-brand px-3 text-sm leading-8 font-semibold text-white">
          사진 올리기
        </Link>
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

/** 설정: 공개 범위, 성인 콘텐츠, 내 얼굴 평가, 바로가기 */
export default function Settings() {
  const { player, refresh } = usePlayer();
  const [adult, setAdult] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저에만 저장된 값
    setAdult(localStorage.getItem(ADULT_KEY) === "1");
  }, []);

  if (!player?.profile) return <p className="py-16 text-center text-mist">불러오는 중…</p>;
  const p = player;

  async function togglePublic() {
    setSaving(true);
    await fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isPublic: !p.isPublic }) });
    await refresh();
    setSaving(false);
  }

  function toggleAdult() {
    if (adult) localStorage.removeItem(ADULT_KEY);
    else localStorage.setItem(ADULT_KEY, "1");
    setAdult(!adult);
  }

  return (
    <>
      <Group title="내 얼굴 평가">
        <FaceScore />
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
            <p>성인 전용 캐릭터 보기</p>
            <p className="mt-0.5 text-sm text-mist">만 19세 이상만 켜 주세요. 끄면 19+ 프로필과 대화를 열 때 다시 확인해요.</p>
          </div>
          <Switch on={adult} onToggle={toggleAdult} label="성인 전용 캐릭터 보기" />
        </div>
      </Group>

      <Group title="내 계정">
        <Row href="/me/edit" icon={<EditIcon className="size-5" />} label="프로필 편집" sub="사진, 닉네임, 재력·학력·직업" />
        <Row href="/activity" icon={<HeartIcon className="size-5" />} label="알림" />
        <Row href="/search" icon={<SearchIcon className="size-5" />} label="누리 검색" sub="취직, 투자, 여행·숙박 예약, 기부" />
      </Group>

      <p className="px-4 py-6 text-xs text-mist">로그인이 생기기 전까지는 이 접속 환경(IP)에 저장돼요.</p>
    </>
  );
}
