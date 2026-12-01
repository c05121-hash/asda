"use client";

import { useId, useState } from "react";
import { FACE_TYPES } from "@/lib/compat";
import {
  ART_STYLE_LABEL,
  ART_STYLES,
  BANGS,
  BODY_TYPES,
  CATEGORY_LABEL,
  EXPOSURE_LABEL,
  EXPOSURE_LEVELS,
  EXPRESSIONS,
  EYE_SHAPES,
  EYE_TILTS,
  EYELIDS,
  FACE_SHAPES,
  FASHION_STYLES,
  FAT_DISTRIBUTIONS,
  FRAME_LABEL,
  FRAME_TYPES,
  HAIR_COLORS,
  HAIR_LENGTHS,
  HAIR_TEXTURES,
  JAWLINES,
  LEVEL3,
  LOOK_PART_LABEL,
  NOSE_TIPS,
  PARTINGS,
  PROFILE_PIC_LABEL,
  PROFILE_PIC_TYPES,
  SIZE3,
  SKIN_TONES,
  SKIN_TEXTURES,
  THICKNESS3,
  type ArtStyle,
  type Exposure,
  type Look,
  type LookPart,
} from "@/lib/lookTypes";
import { FIELD_LABEL, ko } from "./labels";

export type AppearanceBasics = {
  name: string;
  age?: number;
  gender?: "남성" | "여성";
  job?: string;
  hobbies?: string[];
  description?: string;
  personality?: string;
  imageStyle: "anime" | "realistic";
};

type Props = {
  /** 편집 중인 외형 초안 (없으면 '외형 자동 설정'부터) */
  value: Look | null;
  onChange: (look: Look) => void;
  /** 캐릭터 기본 정보 (나이·성별·직업·취미·성격으로 외형을 정한다) */
  basics: AppearanceBasics;
  /** 저장된 캐릭터를 고칠 때 (서버가 권한을 확인한다) */
  characterId?: string;
  disabled?: boolean;
};

type GenPart = LookPart | "appearance" | "all" | "validate";

const BUTTONS: { part: GenPart; label: string }[] = [
  { part: "appearance", label: "외형 자동 설정" },
  { part: "body", label: "신체 수치 자동 생성" },
  { part: "face", label: "얼굴 특징 자동 생성" },
  { part: "fashion", label: "패션 스타일 자동 생성" },
  { part: "photography", label: "사진 촬영 성향 자동 생성" },
  { part: "all", label: "전체 AI 자동 설정" },
];

const BODY_NUMBERS = [
  ["heightCm", 140, 210, 1],
  ["weightKg", 35, 160, 0.5],
  ["shoulderWidthCm", 28, 60, 0.1],
  ["chestCm", 60, 140, 0.1],
  ["waistCm", 50, 130, 0.1],
  ["hipCm", 70, 140, 0.1],
  ["thighCm", 35, 85, 0.1],
  ["calfCm", 25, 55, 0.1],
  ["legRatio", 0.44, 0.5, 0.01],
  ["headToBody", 6.5, 8, 0.1],
  ["muscleLevel", 0, 100, 1],
] as const;

const field = "w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm text-paper focus:border-lamp focus:outline-none disabled:opacity-50";
const btn = "min-h-10 rounded-lg border border-line px-3 text-sm text-paper hover:bg-ink-raised disabled:opacity-50";

/** 캐릭터 외형 편집기: 자동 생성 버튼, 수치·특징 직접 수정, 잠금, 2D 화풍 */
export default function AppearanceEditor({ value, onChange, basics, characterId, disabled }: Props) {
  const uid = useId();
  const [busy, setBusy] = useState<GenPart | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function generate(part: GenPart) {
    setBusy(part);
    setError(null);
    setMsg(null);
    const res = await fetch("/api/looks/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        part,
        look: value ?? undefined,
        characterId,
        basics: characterId ? undefined : { ...basics, age: basics.age ?? 22, gender: basics.gender ?? "여성" },
      }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setError(data.error ?? "외형을 만들지 못했어요.");
    onChange(data.look);
    setMsg(data.fixes?.length ? `자동으로 고친 점: ${data.fixes.join(" ")}` : part === "validate" ? "수치에 모순이 없어요." : "새 외형을 만들었어요. 마음에 들지 않는 부분은 직접 고치거나 다시 눌러 보세요.");
  }

  const locked = (p: LookPart) => Boolean(value?.locks?.[p]);
  const setLock = (p: LookPart, on: boolean) => value && onChange({ ...value, locks: { ...value.locks, [p]: on } });
  const set = <K extends "body" | "face" | "hair" | "fashion" | "photography">(part: K, patch: Partial<Look[K]>) => value && onChange({ ...value, [part]: { ...value[part], ...patch } });

  const select = <K extends "body" | "face" | "hair" | "fashion" | "photography">(part: K, key: keyof Look[K] & string, options: readonly string[], label?: (v: string) => string) => {
    const id = `${uid}-${part}-${key}`;
    const cur = value ? String((value[part] as Record<string, unknown>)[key] ?? "") : "";
    return (
      <div key={id}>
        <label htmlFor={id} className="text-xs text-mist">
          {FIELD_LABEL[key] ?? key}
        </label>
        <select id={id} className={`mt-1 ${field}`} value={cur} disabled={disabled || !value || locked(part as LookPart)} onChange={(e) => set(part, { [key]: e.target.value } as Partial<Look[K]>)}>
          {options.map((o) => (
            <option key={o} value={o}>
              {label ? label(o) : ko(o)}
            </option>
          ))}
        </select>
      </div>
    );
  };

  const section = (p: LookPart, title: string, children: React.ReactNode) => (
    <section className="rounded-xl border border-line p-4" aria-labelledby={`${uid}-${p}`}>
      <div className="flex items-center justify-between gap-3">
        <h3 id={`${uid}-${p}`} className="font-medium text-paper">
          {title}
        </h3>
        <label className="flex items-center gap-2 text-sm text-mist">
          <input type="checkbox" checked={locked(p)} disabled={disabled || !value} onChange={(e) => setLock(p, e.target.checked)} className="size-4 accent-current" />
          잠금
        </label>
      </div>
      {locked(p) && <p className="mt-1 text-xs text-mist">잠근 부분은 자동 생성으로 바뀌지 않아요.</p>}
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{children}</div>
    </section>
  );

  return (
    <div className="space-y-4 text-paper">
      <div className="flex flex-wrap gap-2">
        {BUTTONS.map((b) => (
          <button
            key={b.part}
            type="button"
            onClick={() => generate(b.part)}
            disabled={disabled || busy !== null || (b.part !== "all" && b.part !== "appearance" && !value)}
            className={b.part === "all" ? "min-h-10 rounded-lg bg-lamp px-3 text-sm font-semibold text-black disabled:opacity-50" : btn}
          >
            {busy === b.part ? "만드는 중…" : b.label}
          </button>
        ))}
        {value && (
          <button type="button" onClick={() => generate("validate")} disabled={disabled || busy !== null} className={btn}>
            {busy === "validate" ? "검사 중…" : "수치 검사"}
          </button>
        )}
      </div>
      <div aria-live="polite" className="text-sm">
        {error && <p className="text-lamp-ink">{error}</p>}
        {msg && <p className="text-mist">{msg}</p>}
      </div>

      {!value ? (
        <p className="rounded-xl border border-line bg-ink-raised p-4 text-sm text-mist">나이·성별·직업·취미·성격을 먼저 적고 &lsquo;외형 자동 설정&rsquo;이나 &lsquo;전체 AI 자동 설정&rsquo;을 누르세요. 만든 뒤 직접 고칠 수 있어요.</p>
      ) : (
        <>
          {basics.imageStyle === "anime" && (
            <section className="rounded-xl border border-line p-4">
              <h3 className="font-medium">2D 화풍</h3>
              <p className="mt-1 text-xs text-mist">한 번 정한 화풍은 모든 사진에 그대로 쓰여요. 바꾸면 기준 이미지를 다시 만들어야 해요.</p>
              <div role="radiogroup" aria-label="2D 화풍" className="mt-3 flex flex-wrap gap-2">
                {ART_STYLES.map((a) => (
                  <label key={a} className={`cursor-pointer rounded-lg border px-3 py-2 text-sm ${value.artStyle === a ? "border-lamp text-lamp-ink" : "border-line text-mist"}`}>
                    <input type="radio" name={`${uid}-art`} className="sr-only" checked={value.artStyle === a} disabled={disabled} onChange={() => onChange({ ...value, artStyle: a as ArtStyle })} />
                    {ART_STYLE_LABEL[a]}
                  </label>
                ))}
              </div>
            </section>
          )}

          {section(
            "body",
            LOOK_PART_LABEL.body,
            <>
              {select("body", "bodyType", BODY_TYPES, (v) => v)}
              {select("body", "frameType", FRAME_TYPES, (v) => FRAME_LABEL[v as keyof typeof FRAME_LABEL])}
              {select("body", "fatDistribution", FAT_DISTRIBUTIONS)}
              {BODY_NUMBERS.map(([key, min, max, step]) => {
                const id = `${uid}-body-${key}`;
                return (
                  <div key={key}>
                    <label htmlFor={id} className="text-xs text-mist">
                      {FIELD_LABEL[key]}
                    </label>
                    <input
                      id={id}
                      type="number"
                      inputMode="decimal"
                      min={min}
                      max={max}
                      step={step}
                      value={value.body[key]}
                      disabled={disabled || locked("body")}
                      onChange={(e) => set("body", { [key]: Number(e.target.value) })}
                      className={`mt-1 ${field}`}
                    />
                  </div>
                );
              })}
              <p className="col-span-full text-xs text-mist">{value.body.description}</p>
            </>,
          )}

          {section(
            "face",
            LOOK_PART_LABEL.face,
            <>
              <div>
                <label htmlFor={`${uid}-appeal`} className="text-xs text-mist">
                  외모 수준 (0~100)
                </label>
                <input
                  id={`${uid}-appeal`}
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  className={`mt-1 ${field}`}
                  value={value?.face.appeal ?? ""}
                  disabled={disabled || !value || locked("face")}
                  onChange={(e) => set("face", { appeal: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) })}
                />
              </div>
              {select("face", "faceType", FACE_TYPES, (v) => v)}
              {select("face", "shape", FACE_SHAPES)}
              {select("face", "eyeSize", SIZE3)}
              {select("face", "eyeShape", EYE_SHAPES)}
              {select("face", "eyelid", EYELIDS)}
              {select("face", "eyeTilt", EYE_TILTS)}
              {select("face", "browThickness", THICKNESS3)}
              {select("face", "noseHeight", LEVEL3)}
              {select("face", "noseTip", NOSE_TIPS)}
              {select("face", "lipThickness", THICKNESS3)}
              {select("face", "jawline", JAWLINES)}
              {select("face", "cheekVolume", LEVEL3)}
              {select("face", "skinTone", SKIN_TONES)}
              {select("face", "skinTexture", SKIN_TEXTURES)}
              {select("face", "defaultExpression", EXPRESSIONS)}
              <div className="col-span-full">
                <label htmlFor={`${uid}-marks`} className="text-xs text-mist">
                  점·주근깨 (영어, 쉼표로 구분)
                </label>
                <input
                  id={`${uid}-marks`}
                  value={value.face.marks.join(", ")}
                  disabled={disabled || locked("face")}
                  maxLength={300}
                  onChange={(e) => set("face", { marks: e.target.value.split(",").map((m) => m.trim()).filter(Boolean).slice(0, 4) })}
                  className={`mt-1 ${field}`}
                />
              </div>
              <p className="col-span-full text-xs text-mist">인상: {value.face.impression}</p>
            </>,
          )}

          {section(
            "hair",
            LOOK_PART_LABEL.hair,
            <>
              {select("hair", "length", HAIR_LENGTHS)}
              {select("hair", "color", HAIR_COLORS)}
              {select("hair", "bangs", BANGS)}
              {select("hair", "parting", PARTINGS)}
              {select("hair", "texture", HAIR_TEXTURES)}
            </>,
          )}

          {section(
            "fashion",
            LOOK_PART_LABEL.fashion,
            <>
              {select("fashion", "primary", FASHION_STYLES, (v) => v)}
              {select("fashion", "secondary", FASHION_STYLES, (v) => v)}
              <div>
                <label htmlFor={`${uid}-interest`} className="text-xs text-mist">
                  {FIELD_LABEL.interest} {value.fashion.interest}
                </label>
                <input id={`${uid}-interest`} type="range" min={0} max={100} value={value.fashion.interest} disabled={disabled || locked("fashion")} onChange={(e) => set("fashion", { interest: Number(e.target.value) })} className="mt-2 w-full" />
              </div>
              <div>
                <label htmlFor={`${uid}-exposure`} className="text-xs text-mist">
                  {FIELD_LABEL.exposure}
                </label>
                <select
                  id={`${uid}-exposure`}
                  className={`mt-1 ${field}`}
                  value={value.fashion.exposure ?? "normal"}
                  disabled={disabled || locked("fashion")}
                  onChange={(e) => set("fashion", { exposure: e.target.value as Exposure })}
                  aria-describedby={`${uid}-exposure-help`}
                >
                  {EXPOSURE_LEVELS.map((o) => (
                    <option key={o} value={o}>
                      {EXPOSURE_LABEL[o]}
                    </option>
                  ))}
                </select>
                <p id={`${uid}-exposure-help`} className="mt-1 text-xs text-mist">
                  과감: 스토리·DM 사진에서 파인 옷도 입어요 (피드는 조금 얌전하게). 어떤 경우에도 노출 사진은 만들지 않아요.
                </p>
              </div>
              <details className="col-span-full text-sm">
                <summary className="cursor-pointer text-mist">옷장 {value.wardrobe.length}벌 보기</summary>
                <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                  {value.wardrobe.map((w) => (
                    <li key={w.id} className="text-xs">
                      <span className="text-mist">{CATEGORY_LABEL[w.category]}</span> {w.nameKo}
                    </li>
                  ))}
                </ul>
              </details>
            </>,
          )}

          {section(
            "photography",
            LOOK_PART_LABEL.photography,
            <>
              {select("photography", "profilePic", PROFILE_PIC_TYPES, (v) => PROFILE_PIC_LABEL[v as keyof typeof PROFILE_PIC_LABEL])}
              {select("photography", "faceExposure", ["full", "partial", "hidden"], (v) => (v === "full" ? "잘 보여 줌" : ko(v)))}
              {select("photography", "flash", ["never", "night", "often"])}
              {select("photography", "colorTone", ["warm", "cool", "neutral", "faded", "bright"], (v) => (v === "neutral" ? "자연스러운 톤" : ko(v)))}
              {(["mirrorSelfie", "topDown", "fullBody"] as const).map((k) => (
                <div key={k}>
                  <label htmlFor={`${uid}-${k}`} className="text-xs text-mist">
                    {FIELD_LABEL[k]} {value.photography[k]}
                  </label>
                  <input id={`${uid}-${k}`} type="range" min={0} max={100} value={value.photography[k]} disabled={disabled || locked("photography")} onChange={(e) => set("photography", { [k]: Number(e.target.value) })} className="mt-2 w-full" />
                </div>
              ))}
              <p className="col-span-full text-xs text-mist">{value.photography.notes}</p>
            </>,
          )}
        </>
      )}
    </div>
  );
}
