"use client";

import { useId, useState } from "react";
import { applyBodyControls, bmiOf, bodyTypesFor, controlsOf, figureWord } from "@/lib/bodyControls";
import type { Gender } from "@/lib/compat";
import {
  BODY_DIM_LABEL,
  BODY_DIMS,
  BODY_LIMITS,
  BODY_LEVELS,
  CUPS,
  FAT_DISTRIBUTIONS,
  FRAME_LABEL,
  FRAME_TYPES,
  UNDERBUSTS,
  type Body,
  type BodyDim,
  type BodyLevel,
  type Cup,
} from "@/lib/lookTypes";
import { FIELD_LABEL, ko } from "./labels";

type Props = {
  body: Body;
  gender?: Gender;
  age?: number;
  disabled?: boolean;
  onChange: (body: Body, fixes: string[]) => void;
};

const field = "w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm text-paper focus:border-lamp focus:outline-none disabled:opacity-50";

/** 키·몸무게는 직접, 몸매는 드래그(나쁨~좋음), 나머지는 좁음·중간·넓음과 속옷 사이즈로 고른다 */
export default function BodyEditor({ body, gender, age, disabled, onChange }: Props) {
  const uid = useId();
  const F = gender !== "남성";
  const c = controlsOf(body, gender);
  // 드래그하는 동안만 화면 값을 따로 들고, 손을 떼면 반영한다
  const [dragging, setDragging] = useState<number | null>(null);
  const figure = dragging ?? c.figure;
  const commitFigure = () => {
    if (dragging != null && dragging !== c.figure) apply({ figure: dragging });
    setDragging(null);
  };

  type Patch = Parameters<typeof applyBodyControls>[1];
  const apply = (patch: Patch) => {
    const { body: next, fixes } = applyBodyControls(body, patch, { gender, age: age ?? 22 });
    onChange(next, fixes);
  };

  const bmi = bmiOf(body);
  const types = bodyTypesFor(bmi, gender);

  return (
    <>
      <NumberField id={`${uid}-h`} label="키 (cm)" value={body.heightCm} min={BODY_LIMITS.heightCm[0]} max={BODY_LIMITS.heightCm[1]} step={1} disabled={disabled} onCommit={(v) => apply({ heightCm: v })} />
      <NumberField id={`${uid}-w`} label="몸무게 (kg)" value={body.weightKg} min={BODY_LIMITS.weightKg[0]} max={BODY_LIMITS.weightKg[1]} step={0.5} disabled={disabled} onCommit={(v) => apply({ weightKg: v })} />
      <p className="self-end pb-2 text-xs text-mist">BMI {Math.round(bmi * 10) / 10} · {body.bodyType}</p>

      <div className="col-span-full">
        <label htmlFor={`${uid}-fig`} className="flex justify-between text-xs text-mist">
          <span>몸매</span>
          <span className="text-paper">{figureWord(figure)}</span>
        </label>
        <input
          id={`${uid}-fig`}
          type="range"
          min={0}
          max={100}
          value={figure}
          disabled={disabled}
          onChange={(e) => setDragging(Number(e.target.value))}
          onPointerUp={commitFigure}
          onKeyUp={commitFigure}
          onBlur={commitFigure}
          className="mt-2 w-full"
          aria-valuetext={figureWord(figure)}
        />
        <div className="flex justify-between text-xs text-mist" aria-hidden>
          <span>나쁨</span>
          <span>좋음</span>
        </div>
      </div>

      {F && (
        <div className="col-span-full">
          <p className="text-xs text-mist">
            가슴 사이즈 <span className="ml-1 font-semibold text-paper">{c.underbustCm}{c.cup}</span>
          </p>
          <div className="mt-1 grid grid-cols-2 gap-2">
            <select aria-label="밑가슴둘레" className={field} value={c.underbustCm} disabled={disabled} onChange={(e) => apply({ underbustCm: Number(e.target.value) })}>
              {UNDERBUSTS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            <select aria-label="컵" className={field} value={c.cup} disabled={disabled} onChange={(e) => apply({ cup: e.target.value as Cup })}>
              {CUPS.map((k) => (
                <option key={k} value={k}>
                  {k}컵
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <details className="col-span-full rounded-lg border border-line px-3 py-2">
        <summary className="cursor-pointer text-sm text-paper">세부 설정</summary>
        <div className="mt-3 space-y-3">
          {BODY_DIMS.filter((d) => !(F && d === "chest")).map((d) => (
            <LevelPicker key={d} name={`${uid}-${d}`} dim={d} value={c.levels[d]} disabled={disabled} onPick={(lv) => apply({ levels: { [d]: lv } })} />
          ))}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor={`${uid}-type`} className="text-xs text-mist">
                {FIELD_LABEL.bodyType}
              </label>
              <select id={`${uid}-type`} className={`mt-1 ${field}`} value={body.bodyType} disabled={disabled} onChange={(e) => apply({ bodyType: e.target.value as Body["bodyType"] })}>
                {(types.includes(body.bodyType) ? types : [body.bodyType, ...types]).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${uid}-frame`} className="text-xs text-mist">
                {FIELD_LABEL.frameType}
              </label>
              <select id={`${uid}-frame`} className={`mt-1 ${field}`} value={body.frameType} disabled={disabled} onChange={(e) => apply({ frameType: e.target.value as Body["frameType"] })}>
                {FRAME_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {FRAME_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${uid}-fat`} className="text-xs text-mist">
                {FIELD_LABEL.fatDistribution}
              </label>
              <select id={`${uid}-fat`} className={`mt-1 ${field}`} value={body.fatDistribution} disabled={disabled} onChange={(e) => apply({ fatDistribution: e.target.value as Body["fatDistribution"] })}>
                {FAT_DISTRIBUTIONS.map((t) => (
                  <option key={t} value={t}>
                    {ko(t)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-xs text-mist">체형은 키·몸무게에 맞는 것만 고를 수 있어요. 몸매를 바꾸면 세부 설정은 그대로 두고 비율만 다시 맞춰요.</p>
        </div>
      </details>
    </>
  );
}

function LevelPicker({ name, dim, value, disabled, onPick }: { name: string; dim: BodyDim; value: BodyLevel; disabled?: boolean; onPick: (lv: BodyLevel) => void }) {
  const l = BODY_DIM_LABEL[dim];
  return (
    <div role="radiogroup" aria-label={l.name} className="grid grid-cols-[6rem_1fr] items-center gap-2">
      <span className="text-xs text-mist">{l.name}</span>
      <div className="grid grid-cols-3 gap-1">
        {BODY_LEVELS.map((lv, i) => (
          <label key={lv} className={`cursor-pointer rounded-lg border px-2 py-1.5 text-center text-sm ${value === lv ? "border-lamp text-lamp-ink" : "border-line text-mist"} ${disabled ? "opacity-50" : ""}`}>
            <input type="radio" name={name} className="sr-only" checked={value === lv} disabled={disabled} onChange={() => onPick(lv)} />
            {l.levels[i]}
          </label>
        ))}
      </div>
    </div>
  );
}

/** 입력하는 동안은 값을 고치지 않고, 칸을 벗어나거나 Enter를 누를 때 반영한다 */
function NumberField({ id, label, value, min, max, step, disabled, onCommit }: { id: string; label: string; value: number; min: number; max: number; step: number; disabled?: boolean; onCommit: (v: number) => void }) {
  // 입력 중일 때만 글자를 따로 들고, 아니면 저장된 값을 보여 준다
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft == null) return;
    const n = Number(draft);
    setDraft(null);
    if (!Number.isFinite(n) || draft.trim() === "") return;
    const v = Math.max(min, Math.min(max, n));
    if (v !== value) onCommit(v);
  };
  return (
    <div>
      <label htmlFor={id} className="text-xs text-mist">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={draft ?? String(value)}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
        className={`mt-1 ${field}`}
      />
    </div>
  );
}

