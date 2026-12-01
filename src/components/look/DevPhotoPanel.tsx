"use client";

import { useCallback, useEffect, useState } from "react";
import type { QaResult } from "@/lib/lookTypes";
import { QaScores } from "./IdentityPanel";

type Meta = {
  id: string;
  url: string;
  characterId: string;
  characterName: string;
  kind: string;
  purpose: string;
  scene?: string;
  prompt: string;
  refs: { role: string; label: string; url: string }[];
  cards: { composition?: string; style?: string };
  model: string;
  createdAt: string;
  ms: number;
  attempts: { n: number; overall: number; pass: boolean; fix?: string }[];
  qa: QaResult | null;
  outfitKey?: string;
  activity?: string;
};

type Props = {
  /** 이 캐릭터의 사진만 (없으면 전체) */
  characterId?: string;
  limit?: number;
};

/** 개발자 전용: 최근 생성 이미지의 프롬프트·참고 이미지·모델·시간·품질 검사. 운영 모드에서는 아무것도 그리지 않는다. */
export default function DevPhotoPanel({ characterId, limit = 12 }: Props) {
  const [photos, setPhotos] = useState<Meta[] | null>(null);
  const [queue, setQueue] = useState<{ active: number; waiting: number } | null>(null);
  const [hidden, setHidden] = useState(false);

  const load = useCallback(async () => {
    const q = new URLSearchParams({ limit: String(limit) });
    if (characterId) q.set("characterId", characterId);
    const res = await fetch(`/api/dev/photos?${q}`, { cache: "no-store" });
    if (res.status === 404) return setHidden(true);
    const data = await res.json().catch(() => null);
    if (!data) return;
    setPhotos(data.photos);
    setQueue(data.queue);
  }, [characterId, limit]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 비동기 fetch 결과로만 상태를 바꾼다
    load();
  }, [load]);

  if (hidden) return null;

  return (
    <section className="space-y-3 rounded-xl border border-dashed border-line p-4 text-paper" aria-label="개발자 사진 패널">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">개발자: 최근 생성 이미지</h2>
        <div className="flex items-center gap-3 text-xs text-mist">
          {queue && (
            <span>
              이미지 큐 {queue.active}개 진행 · {queue.waiting}개 대기
            </span>
          )}
          <button type="button" onClick={load} className="min-h-9 rounded-lg border border-line px-3 text-paper hover:bg-ink-raised">
            새로고침
          </button>
        </div>
      </div>
      {!photos ? (
        <p className="text-xs text-mist">불러오는 중…</p>
      ) : photos.length === 0 ? (
        <p className="text-xs text-mist">아직 생성한 이미지가 없어요.</p>
      ) : (
        <ul className="space-y-4">
          {photos.map((p) => (
            <li key={p.id} className="grid gap-3 border-t border-line pt-3 sm:grid-cols-[8rem_1fr]">
              {/* eslint-disable-next-line @next/next/no-img-element -- 생성 이미지 */}
              <img src={p.url} alt={`${p.characterName} ${p.kind}`} className="w-32 rounded-lg border border-line" loading="lazy" />
              <div className="min-w-0 space-y-1 text-xs">
                <p className="text-sm text-paper">
                  {p.characterName} · {p.kind} · {p.purpose}
                </p>
                <p className="text-mist">
                  {new Date(p.createdAt).toLocaleString("ko-KR")} · {p.model} · {(p.ms / 1000).toFixed(1)}초 · 시도 {p.attempts.length}회
                  {p.activity ? ` · 상황 ${p.activity}` : ""}
                </p>
                <p className="text-mist">
                  참고 이미지: {p.refs.length ? p.refs.map((r) => `${r.role === "identity" ? "기준" : "옷"}(${r.label})`).join(", ") : "없음"} · 카드: {p.cards.composition ?? "-"} / {p.cards.style ?? "-"}
                </p>
                <QaScores qa={p.qa} />
                {p.attempts.some((a) => a.fix) && (
                  <p className="text-mist">재생성 지시: {p.attempts.filter((a) => a.fix).map((a) => a.fix).join(" / ")}</p>
                )}
                <details>
                  <summary className="cursor-pointer text-mist">프롬프트 보기</summary>
                  <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-ink-raised p-2 text-[11px] leading-relaxed text-paper">{p.prompt}</pre>
                </details>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
