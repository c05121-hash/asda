"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { IDENTITY_LABEL, IDENTITY_SHOTS, QA_KEYS, QA_LABEL, SHOT_KINDS, SHOT_LABEL, type IdentityPack, type QaResult, type ShotKind } from "@/lib/lookTypes";

type Job = { state: "running" | "done" | "error"; step?: string; done: string[]; error?: string } | null;
type Preview = { kind: ShotKind; url: string; qa: QaResult | null };

type Props = {
  /** 저장된 캐릭터 ID */
  characterId: string;
};

const btn = "min-h-10 rounded-lg border border-line px-3 text-sm text-paper hover:bg-ink-raised disabled:opacity-50";

const QA_FLAG_LABEL: Record<string, string> = { bangsMismatch: "앞머리 불일치", hairColorShift: "머리색 변화", unwantedHeadwear: "쓰지 않아야 할 모자·마스크", explicit: "노출 문제" };

/** 품질 점수 표 (0~10, 해당 없음은 —) */
export function QaScores({ qa }: { qa: QaResult | null }) {
  if (!qa) return <p className="text-xs text-mist">품질 검사를 하지 않았어요.</p>;
  if (qa.error) return <p className="text-xs text-mist">품질 검사를 하지 못했어요.</p>;
  return (
    <div className="text-xs">
      <p className="font-medium text-paper">
        종합 {qa.overall}점 {qa.pass ? "· 통과" : "· 기준 미달"}
        {qa.apparentAge ? <span className="font-normal text-mist"> · 보이는 나이(추정): {qa.apparentAge}</span> : null}
      </p>
      <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 sm:grid-cols-3">
        {QA_KEYS.filter((k) => qa.scores[k] != null).map((k) => (
          <div key={k} className="flex justify-between gap-2">
            <dt className="text-mist">{QA_LABEL[k]}</dt>
            <dd className={(qa.scores[k] as number) < 6 ? "text-lamp-ink" : "text-paper"}>{qa.scores[k]}</dd>
          </div>
        ))}
      </dl>
      {qa.flags?.length ? <p className="mt-1 text-lamp-ink">꼭 맞춰야 할 것 어김: {qa.flags.map((f) => QA_FLAG_LABEL[f] ?? f).join(", ")}</p> : null}
      {qa.issues.length > 0 && (
        <ul className="mt-1 list-disc pl-4 text-mist">
          {qa.issues.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 기준 이미지(정면·45도·옆·상반신·전신)와 사진 종류별 미리보기 */
export default function IdentityPanel({ characterId }: Props) {
  const uid = useId();
  const [identity, setIdentity] = useState<IdentityPack>({});
  const [job, setJob] = useState<Job>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<ShotKind>("selfie");
  const [previewing, setPreviewing] = useState(false);
  const [previews, setPreviews] = useState<Preview[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(`/api/looks/${characterId}`, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "외형 정보를 불러오지 못했어요.");
    setIdentity(data.look?.identity ?? {});
    setJob(data.job ?? null);
    setCanEdit(Boolean(data.canEdit));
    setLoaded(true);
  }, [characterId]);

  useEffect(() => {
    // 외부 API에서 처음 한 번 불러온다
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 비동기 fetch 결과로만 상태를 바꾼다
    load();
  }, [load]);

  // 생성 중이면 3초마다 상태 확인
  useEffect(() => {
    if (job?.state !== "running") return;
    const t = setInterval(async () => {
      const res = await fetch(`/api/looks/${characterId}/identity`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!data) return;
      setIdentity(data.identity ?? {});
      setJob(data.job ?? null);
    }, 3000);
    return () => clearInterval(t);
  }, [job?.state, characterId]);

  async function start(regenerate: boolean) {
    setError(null);
    const res = await fetch(`/api/looks/${characterId}/identity`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regenerate }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "기준 이미지를 만들지 못했어요.");
    setJob(data.job);
  }

  async function preview() {
    setPreviewing(true);
    setError(null);
    const res = await fetch(`/api/looks/${characterId}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind }),
    });
    const data = await res.json().catch(() => ({}));
    setPreviewing(false);
    if (!res.ok) return setError(data.error ?? "미리보기를 만들지 못했어요.");
    setPreviews((p) => [{ kind, url: data.url, qa: data.qa ?? null }, ...p].slice(0, 6));
  }

  const has = IDENTITY_SHOTS.some((s) => identity[s]);
  const running = job?.state === "running";
  const v = identity.generatedAt ? `?v=${encodeURIComponent(identity.generatedAt)}` : "";

  return (
    <section className="space-y-4 text-paper" aria-labelledby={`${uid}-title`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${uid}-title`} className="font-medium">
          기준 이미지
        </h2>
        {canEdit && (
          <div className="flex gap-2">
            {!has ? (
              <button type="button" onClick={() => start(false)} disabled={running} className="min-h-10 rounded-lg bg-lamp px-3 text-sm font-semibold text-black disabled:opacity-50">
                기준 이미지 생성
              </button>
            ) : (
              <button type="button" onClick={() => start(true)} disabled={running} className={btn}>
                다시 생성
              </button>
            )}
          </div>
        )}
      </div>
      <p className="text-xs text-mist">모든 프로필·셀카·OOTD·피드 사진은 이 이미지들을 참고해 같은 사람으로 만들어요. 정면을 먼저 만들고 나머지를 정면에 맞춰요.</p>
      <div aria-live="polite" className="text-sm">
        {running && (
          <p className="text-mist">
            만드는 중… {job?.step ? `${IDENTITY_LABEL[job.step as keyof typeof IDENTITY_LABEL] ?? job.step} ` : ""}({job?.done.length ?? 0}/5)
          </p>
        )}
        {job?.state === "error" && <p className="text-lamp-ink">{job.error}</p>}
        {error && <p className="text-lamp-ink">{error}</p>}
      </div>

      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {IDENTITY_SHOTS.map((s) => (
          <li key={s} className="space-y-1">
            <div className="aspect-[3/4] overflow-hidden rounded-lg border border-line bg-ink-raised">
              {identity[s] ? (
                // eslint-disable-next-line @next/next/no-img-element -- 생성 이미지는 이미 WebP로 줄여 둠
                <img src={`${identity[s]}${v}`} alt={`${IDENTITY_LABEL[s]} 기준 이미지`} className="size-full object-cover" loading="lazy" />
              ) : (
                <span className="grid size-full place-items-center text-xs text-mist">{loaded ? "없음" : "…"}</span>
              )}
            </div>
            <p className="text-center text-xs text-mist">{IDENTITY_LABEL[s]}</p>
          </li>
        ))}
      </ul>

      {canEdit && (
        <div className="space-y-3 rounded-xl border border-line p-4">
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor={`${uid}-kind`} className="text-xs text-mist">
                사진 종류 미리보기
              </label>
              <select id={`${uid}-kind`} value={kind} onChange={(e) => setKind(e.target.value as ShotKind)} className="mt-1 block rounded-lg border border-line bg-ink px-3 py-2 text-sm text-paper focus:border-lamp focus:outline-none">
                {SHOT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {SHOT_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" onClick={preview} disabled={previewing || !has} className={btn}>
              {previewing ? "만드는 중… (1분쯤)" : "미리보기 만들기"}
            </button>
          </div>
          {!has && <p className="text-xs text-mist">기준 이미지를 먼저 만들어 주세요.</p>}
          <ul className="grid gap-4 sm:grid-cols-2">
            {previews.map((p) => (
              <li key={p.url} className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- 생성 이미지 */}
                <img src={p.url} alt={`${SHOT_LABEL[p.kind]} 미리보기`} className="w-full rounded-lg border border-line" loading="lazy" />
                <p className="text-sm font-medium">{SHOT_LABEL[p.kind]}</p>
                <QaScores qa={p.qa} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
