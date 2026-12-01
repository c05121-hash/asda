"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CharacterInput } from "@/lib/characters";

type Props = { initial?: CharacterInput & { id: string } };

const EMPTY: CharacterInput = {
  name: "",
  tagline: "",
  description: "",
  personality: "",
  speechStyle: "",
  scenario: "",
  greeting: "",
  exampleDialogues: "",
  tags: [],
  visibility: "public",
  isAdult: false,
};

type TextKey = Exclude<keyof CharacterInput, "tags" | "visibility" | "isAdult">;
const FIELDS: { key: TextKey; label: string; hint: string; max: number; rows?: number; required?: boolean }[] = [
  { key: "name", label: "이름", hint: "", max: 30, required: true },
  { key: "tagline", label: "한 줄 소개", hint: "목록에 보이는 문장이에요.", max: 60, required: true },
  { key: "description", label: "인물 소개", hint: "나이, 직업, 배경처럼 누구인지 알려 주세요.", max: 1000, rows: 4 },
  { key: "personality", label: "성격", hint: "", max: 1000, rows: 3 },
  { key: "speechStyle", label: "말투", hint: "존댓말·반말, 자주 쓰는 표현 등", max: 500, rows: 2 },
  { key: "scenario", label: "상황", hint: "대화가 시작되는 장소와 둘의 관계", max: 1000, rows: 3 },
  { key: "greeting", label: "첫 인사", hint: "대화방을 열면 캐릭터가 먼저 하는 말이에요. 행동은 (괄호) 안에 써요.", max: 1000, rows: 3, required: true },
  { key: "exampleDialogues", label: "예시 대화", hint: "사용자: … / 캐릭터 이름: … 형식으로 두세 번 주고받기", max: 2000, rows: 4 },
];

export default function CharacterForm({ initial }: Props) {
  const router = useRouter();
  const [v, setV] = useState<CharacterInput>(initial ?? EMPTY);
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = {
      ...v,
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5),
    };
    const res = await fetch(initial ? `/api/characters/${initial.id}` : "/api/characters", {
      method: initial ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return setError(data.error ?? "저장하지 못했어요. 다시 시도해 주세요.");
    router.push(`/characters/${data.id}`);
    router.refresh();
  }

  async function onDelete() {
    if (!initial) return;
    setSaving(true);
    const res = await fetch(`/api/characters/${initial.id}`, { method: "DELETE" });
    setSaving(false);
    if (!res.ok) return setError("삭제하지 못했어요.");
    router.push("/me");
    router.refresh();
  }

  const input = "w-full rounded-xl border border-line bg-ink-raised px-4 py-3 leading-relaxed placeholder:text-mist/60 focus:border-lamp focus:outline-none";

  return (
    <form onSubmit={onSubmit} className="space-y-7">
      {FIELDS.map((f) => (
        <div key={f.key}>
          <label htmlFor={f.key} className="flex items-baseline justify-between gap-4">
            <span className="font-medium">
              {f.label}
              {f.required && <span className="ml-1 text-lamp" aria-hidden>*</span>}
            </span>
            <span className="text-xs text-mist">
              {v[f.key].length}/{f.max}
            </span>
          </label>
          {f.hint && <p id={`${f.key}-hint`} className="mt-1 text-sm text-mist">{f.hint}</p>}
          {f.rows ? (
            <textarea
              id={f.key}
              rows={f.rows}
              required={f.required}
              maxLength={f.max}
              aria-describedby={f.hint ? `${f.key}-hint` : undefined}
              value={v[f.key]}
              onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
              className={`mt-2 ${input}`}
            />
          ) : (
            <input
              id={f.key}
              required={f.required}
              maxLength={f.max}
              aria-describedby={f.hint ? `${f.key}-hint` : undefined}
              value={v[f.key]}
              onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
              className={`mt-2 ${input}`}
            />
          )}
        </div>
      ))}

      <div>
        <label htmlFor="tags" className="font-medium">태그</label>
        <p id="tags-hint" className="mt-1 text-sm text-mist">쉼표로 구분해 최대 5개</p>
        <input id="tags" aria-describedby="tags-hint" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="로맨스, 판타지" className={`mt-2 ${input}`} />
      </div>

      <fieldset>
        <legend className="font-medium">공개 범위</legend>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {([
            ["public", "공개", "탐색 화면에 올라가 누구나 대화할 수 있어요."],
            ["private", "나만 보기", "나만 대화할 수 있어요."],
          ] as const).map(([val, label, desc]) => (
            <label key={val} className={`cursor-pointer rounded-xl border p-4 ${v.visibility === val ? "border-lamp" : "border-line"}`}>
              <input type="radio" name="visibility" value={val} checked={v.visibility === val} onChange={() => setV({ ...v, visibility: val })} className="sr-only" />
              <span className="block font-medium">{label}</span>
              <span className="mt-1 block text-sm text-mist">{desc}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-4">
        <input type="checkbox" checked={v.isAdult} onChange={(e) => setV({ ...v, isAdult: e.target.checked })} className="mt-1 size-4 accent-[var(--lamp)]" />
        <span>
          <span className="block font-medium">성인 전용(19+)</span>
          <span className="mt-1 block text-sm text-mist">성인 간의 성적 표현을 허용해요. 19세 이상 확인을 거친 사람만 볼 수 있어요. 등장인물은 모두 성인이어야 해요.</span>
        </span>
      </label>

      {error && <p role="alert" className="text-lamp">{error}</p>}

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button type="submit" disabled={saving} className="h-12 rounded-xl bg-lamp px-6 font-semibold text-ink disabled:opacity-50">
          {initial ? "변경 사항 저장" : v.visibility === "public" ? "만들고 공개하기" : "만들기"}
        </button>
        {initial && (
          <button type="button" onClick={onDelete} disabled={saving} className="h-12 rounded-xl px-4 text-mist hover:text-paper">
            캐릭터 삭제
          </button>
        )}
      </div>
    </form>
  );
}
