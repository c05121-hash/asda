"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CAREER_LEVELS, EDUCATION_LEVELS, WEALTH_LEVELS } from "@/lib/compat";
import { usePlayer, type Profile } from "./PlayerProvider";

const EMPTY: Profile = {
  nickname: "",
  age: 20,
  gender: "밝히지 않음",
  job: "",
  hobbies: "",
  personality: "",
  appearance: "",
  intro: "",
  wealth: "보통",
  education: "4년제",
  career: "일반 회사원·자영업",
  interestedIn: "모두",
};

const SPECS: { key: "wealth" | "education" | "career"; label: string; hint: string; options: readonly (readonly [string, number])[] }[] = [
  { key: "wealth", label: "재력", hint: "시작 자금이 정해져요. 게임 안에서 벌고 쓰면서 바뀌어요.", options: WEALTH_LEVELS },
  { key: "education", label: "학력", hint: "", options: EDUCATION_LEVELS },
  { key: "career", label: "직업 수준", hint: "게임 안에서 취직하면 그 직장으로 바뀌어요.", options: CAREER_LEVELS },
];

const FIELDS: { key: keyof Profile; label: string; hint?: string; max: number; rows?: number }[] = [
  { key: "job", label: "직업", hint: "대학생, 직장인, 프리랜서 등", max: 40 },
  { key: "hobbies", label: "취미·관심사", hint: "쉼표로 구분", max: 100 },
  { key: "personality", label: "성격", max: 200, rows: 2 },
  { key: "appearance", label: "외모·스타일", hint: "상대가 나를 어떻게 보는지에 쓰여요", max: 200, rows: 2 },
  { key: "intro", label: "한마디 소개", max: 300, rows: 3 },
];

export default function ProfileForm({ submitLabel, next }: { submitLabel: string; next?: string }) {
  const { player, refresh } = usePlayer();
  const router = useRouter();
  const [v, setV] = useState<Profile>({ ...EMPTY, ...player?.profile });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    const res = await fetch("/api/me", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return setError(data.error ?? "저장하지 못했어요.");
    await refresh();
    setSaved(true);
    if (next) router.push(next);
  }

  const input = "mt-2 w-full rounded-xl border border-line bg-ink-raised px-4 py-3 placeholder:text-mist/60 focus:border-paper focus:outline-none";

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-[1fr_8rem]">
        <div>
          <label htmlFor="nickname" className="font-medium">닉네임<span className="ml-1 text-lamp-ink" aria-hidden>*</span></label>
          <input id="nickname" required maxLength={20} value={v.nickname} onChange={(e) => setV({ ...v, nickname: e.target.value })} className={input} />
        </div>
        <div>
          <label htmlFor="age" className="font-medium">나이<span className="ml-1 text-lamp-ink" aria-hidden>*</span></label>
          <input id="age" type="number" inputMode="numeric" required min={19} max={99} value={v.age} onChange={(e) => setV({ ...v, age: Number(e.target.value) })} className={input} />
        </div>
      </div>
      <fieldset>
        <legend className="font-medium">성별</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(["남성", "여성", "기타", "밝히지 않음"] as const).map((g) => (
            <label key={g} className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center text-sm ${v.gender === g ? "border-paper" : "border-line text-mist"}`}>
              <input type="radio" name="gender" className="sr-only" checked={v.gender === g} onChange={() => setV({ ...v, gender: g })} />
              {g}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-medium">관심 있는 성별</legend>
        <p className="mt-1 text-sm text-mist">누가 먼저 연락해 올지, 누구와 연애할 수 있는지에 쓰여요. 동성 친구와의 대화는 언제든 할 수 있어요.</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {(["여성", "남성", "모두"] as const).map((g) => (
            <label key={g} className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center text-sm ${v.interestedIn === g ? "border-paper" : "border-line text-mist"}`}>
              <input type="radio" name="interestedIn" className="sr-only" checked={v.interestedIn === g} onChange={() => setV({ ...v, interestedIn: g })} />
              {g}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-6 sm:grid-cols-3">
        {SPECS.map((f) => (
          <div key={f.key}>
            <label htmlFor={f.key} className="font-medium">{f.label}</label>
            <select id={f.key} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} className={input}>
              {f.options.map(([label]) => (
                <option key={label} value={label}>{label}</option>
              ))}
            </select>
            {f.hint && <p className="mt-1 text-xs text-mist">{f.hint}</p>}
          </div>
        ))}
      </div>
      {FIELDS.map((f) => (
        <div key={f.key}>
          <label htmlFor={f.key} className="font-medium">{f.label}</label>
          {f.hint && <p className="mt-1 text-sm text-mist">{f.hint}</p>}
          {f.rows ? (
            <textarea id={f.key} rows={f.rows} maxLength={f.max} value={String(v[f.key])} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} className={input} />
          ) : (
            <input id={f.key} maxLength={f.max} value={String(v[f.key])} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} className={input} />
          )}
        </div>
      ))}
      {error && <p role="alert" className="text-lamp-ink">{error}</p>}
      <div className="flex items-center gap-4">
        <button type="submit" disabled={saving} className="h-12 rounded-xl bg-brand px-6 font-semibold text-white disabled:opacity-50">{submitLabel}</button>
        {saved && !next && <p role="status" className="text-sm text-mist">저장했어요.</p>}
      </div>
    </form>
  );
}
