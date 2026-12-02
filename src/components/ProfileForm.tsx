"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { JOBS, UNI_STATUS, UNIVERSITIES } from "@/lib/careers";
import { WEALTH_LEVELS } from "@/lib/compat";
import { ageFrom, BODY_TYPES, DRINKING, MBTIS, REGIONS, SMOKING } from "@/lib/validation";
import { usePlayer, type Profile } from "./PlayerProvider";

const EMPTY: Profile = {
  nickname: "",
  age: 22,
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
  birthYear: undefined,
  birthMonth: undefined,
  birthDay: undefined,
  heightCm: undefined,
  bodyType: "보통",
  mbti: "모름",
  region: "서울",
  drinking: "가끔",
  smoking: "안 피워요",
  jobId: "student",
  jobRank: "재학",
  university: "수도권 대학",
  uniStatus: "재학",
};

const THIS_YEAR = 2026;
const YEARS = Array.from({ length: THIS_YEAR - 19 - 1950 + 1 }, (_, i) => THIS_YEAR - 19 - i);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const daysIn = (y?: number, m?: number) => (y && m ? new Date(y, m, 0).getDate() : 31);

const SPECS: { key: "wealth"; label: string; hint: string; options: readonly (readonly [string, number])[] }[] = [
  { key: "wealth", label: "재산", hint: "", options: WEALTH_LEVELS },
];

const input = "mt-2 w-full rounded-xl border border-line bg-ink px-4 py-3 placeholder:text-mist/70 focus:border-paper focus:outline-none";
const selectCls = "mt-2 w-full rounded-xl border border-line bg-ink px-3 py-3 focus:border-paper focus:outline-none";

function Chips<T extends string>({ name, value, options, onChange, cols = 4 }: { name: string; value: T | undefined; options: readonly T[]; onChange: (v: T) => void; cols?: number }) {
  return (
    <div className={`mt-2 grid gap-2 ${cols === 2 ? "grid-cols-2" : cols === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"}`}>
      {options.map((o) => (
        <label key={o} className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center text-sm ${value === o ? "border-paper font-semibold" : "border-line text-mist"}`}>
          <input type="radio" name={name} className="sr-only" checked={value === o} onChange={() => onChange(o)} />
          {o}
        </label>
      ))}
    </div>
  );
}

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-5 border-t border-line pt-6 first:border-0 first:pt-0">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {desc && <p className="mt-0.5 text-sm text-mist">{desc}</p>}
      </div>
      {children}
    </section>
  );
}

const Req = () => (
  <span className="ml-1 text-lamp-ink" aria-hidden>
    *
  </span>
);

/** 시작할 때와 프로필 편집에서 쓰는 내 정보 입력 */
export default function ProfileForm({ submitLabel, next }: { submitLabel: string; next?: string }) {
  const { player, refresh } = usePlayer();
  const router = useRouter();
  const [v, setV] = useState<Profile>(() => {
    const prev = player?.profile;
    if (!prev) return EMPTY;
    // 예전 프로필(나이만 있음)은 출생 연도를 나이에서 추정해 채운다
    return { ...EMPTY, ...prev, birthYear: prev.birthYear ?? THIS_YEAR - prev.age };
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const set = <K extends keyof Profile>(k: K, val: Profile[K]) => setV((prev) => ({ ...prev, [k]: val }));
  const age = v.birthYear && v.birthMonth && v.birthDay ? ageFrom(v.birthYear, v.birthMonth, v.birthDay) : null;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!v.birthYear || !v.birthMonth || !v.birthDay) return setError("생년월일을 모두 골라 주세요.");
    if (age !== null && age < 19) return setError("다락은 만 19세 이상만 이용할 수 있어요.");
    setSaving(true);
    setError(null);
    setSaved(false);
    const res = await fetch("/api/me", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...v, age: age ?? v.age }) });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return setError(data.error ?? "저장하지 못했어요.");
    await refresh();
    setSaved(true);
    if (next) router.push(next);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-8">
      <Section title="기본 정보">
        <div>
          <label htmlFor="nickname" className="font-medium">
            닉네임
            <Req />
          </label>
          <input id="nickname" required maxLength={20} value={v.nickname} onChange={(e) => set("nickname", e.target.value)} className={input} />
        </div>
        <fieldset>
          <legend className="font-medium">
            성별
            <Req />
          </legend>
          <Chips name="gender" value={v.gender} options={["남성", "여성", "기타", "밝히지 않음"] as const} onChange={(g) => set("gender", g)} />
        </fieldset>
        <fieldset>
          <legend className="font-medium">
            생년월일
            <Req />
            {age !== null && <span className="ml-2 text-sm font-normal text-mist">만 {age}세</span>}
          </legend>
          <div className="grid grid-cols-[1.4fr_1fr_1fr] gap-2">
            <label className="sr-only" htmlFor="birthYear">
              태어난 해
            </label>
            <select id="birthYear" required value={v.birthYear ?? ""} onChange={(e) => set("birthYear", Number(e.target.value) || undefined)} className={selectCls}>
              <option value="">년도</option>
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}년생
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="birthMonth">
              태어난 달
            </label>
            <select id="birthMonth" required value={v.birthMonth ?? ""} onChange={(e) => set("birthMonth", Number(e.target.value) || undefined)} className={selectCls}>
              <option value="">월</option>
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  {m}월
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="birthDay">
              태어난 날
            </label>
            <select id="birthDay" required value={v.birthDay ?? ""} onChange={(e) => set("birthDay", Number(e.target.value) || undefined)} className={selectCls}>
              <option value="">일</option>
              {Array.from({ length: daysIn(v.birthYear, v.birthMonth) }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}일
                </option>
              ))}
            </select>
          </div>
        </fieldset>
        <fieldset>
          <legend className="font-medium">관심 있는 성별</legend>
          <Chips name="interestedIn" value={v.interestedIn} options={["여성", "남성", "모두"] as const} onChange={(g) => set("interestedIn", g)} cols={3} />
        </fieldset>
        <div>
          <label htmlFor="region" className="font-medium">
            사는 곳
          </label>
          <select id="region" value={v.region ?? "서울"} onChange={(e) => set("region", e.target.value)} className={selectCls}>
            {REGIONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </div>
      </Section>

      <Section title="외모" desc="상대가 나를 떠올리는 모습이에요. 실제 외모 점수는 설정에서 얼굴 사진으로 평가받아요.">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="heightCm" className="font-medium">
              키
            </label>
            <div className="relative">
              <input
                id="heightCm"
                type="number"
                inputMode="numeric"
                min={130}
                max={220}
                placeholder={v.gender === "여성" ? "162" : "175"}
                value={v.heightCm ?? ""}
                onChange={(e) => set("heightCm", e.target.value ? Number(e.target.value) : undefined)}
                className={`${input} pr-12`}
              />
              <span className="pointer-events-none absolute top-1/2 right-4 mt-1 -translate-y-1/2 text-sm text-mist">cm</span>
            </div>
          </div>
          <div>
            <label htmlFor="bodyType" className="font-medium">
              체형
            </label>
            <select id="bodyType" value={v.bodyType ?? "보통"} onChange={(e) => set("bodyType", e.target.value)} className={selectCls}>
              {BODY_TYPES.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="appearance" className="font-medium">
            외모 특징
          </label>
          <p className="mt-1 text-sm text-mist">예: 웃을 때 눈이 휘어짐, 짧은 투블럭, 안경, 왼쪽 볼 보조개</p>
          <textarea id="appearance" rows={2} maxLength={200} value={v.appearance} onChange={(e) => set("appearance", e.target.value)} className={input} />
        </div>
      </Section>

      <Section title="성격">
        <div>
          <label htmlFor="personality" className="font-medium">
            성격
          </label>
          <textarea id="personality" rows={2} maxLength={200} placeholder="예: 낯은 가리는데 친해지면 장난 많음" value={v.personality} onChange={(e) => set("personality", e.target.value)} className={input} />
        </div>
        <div>
          <label htmlFor="mbti" className="font-medium">
            MBTI
          </label>
          <select id="mbti" value={v.mbti ?? "모름"} onChange={(e) => set("mbti", e.target.value)} className={selectCls}>
            {MBTIS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="hobbies" className="font-medium">
            취미·관심사
          </label>
          <input id="hobbies" maxLength={100} placeholder="쉼표로 구분: 헬스, 카페, 게임" value={v.hobbies} onChange={(e) => set("hobbies", e.target.value)} className={input} />
        </div>
      </Section>

      <Section title="직업과 재산">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="jobId" className="font-medium">
              직업
            </label>
            <select
              id="jobId"
              value={v.jobId ?? ""}
              onChange={(e) => {
                const j = JOBS.find((x) => x.id === e.target.value);
                setV({ ...v, jobId: e.target.value, jobRank: j?.ranks[0][0] });
              }}
              className={selectCls}
            >
              <option value="">선택</option>
              {JOBS.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="jobRank" className="font-medium">
              직급
            </label>
            <select id="jobRank" value={v.jobRank ?? ""} onChange={(e) => set("jobRank", e.target.value)} className={selectCls} disabled={!v.jobId}>
              {(JOBS.find((x) => x.id === v.jobId)?.ranks ?? []).map(([r, pay]) => (
                <option key={r} value={r}>
                  {r === "-" ? "없음" : r}
                  {pay ? ` · 월 ${pay.toLocaleString("ko-KR")}만 원` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="university" className="font-medium">
              학교
            </label>
            <select id="university" value={v.university ?? ""} onChange={(e) => set("university", e.target.value)} className={selectCls}>
              <option value="">선택</option>
              {UNIVERSITIES.map(([u]) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="uniStatus" className="font-medium">
              상태
            </label>
            <select id="uniStatus" value={v.uniStatus ?? ""} onChange={(e) => set("uniStatus", e.target.value)} className={selectCls} disabled={!v.university || v.university === "고졸"}>
              {UNI_STATUS.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          {SPECS.map((f) => (
            <div key={f.key}>
              <label htmlFor={f.key} className="font-medium">
                {f.label}
              </label>
              <select id={f.key} value={v[f.key]} onChange={(e) => set(f.key, e.target.value)} className={selectCls}>
                {f.options.map(([label]) => (
                  <option key={label} value={label}>
                    {label}
                  </option>
                ))}
              </select>
              {f.hint && <p className="mt-1 text-xs text-mist">{f.hint}</p>}
            </div>
          ))}
        </div>
      </Section>

      <Section title="생활">
        <fieldset>
          <legend className="font-medium">술</legend>
          <Chips name="drinking" value={v.drinking as (typeof DRINKING)[number]} options={DRINKING} onChange={(x) => set("drinking", x)} />
        </fieldset>
        <fieldset>
          <legend className="font-medium">담배</legend>
          <Chips name="smoking" value={v.smoking as (typeof SMOKING)[number]} options={SMOKING} onChange={(x) => set("smoking", x)} />
        </fieldset>
        <div>
          <label htmlFor="intro" className="font-medium">
            한마디 소개
          </label>
          <textarea id="intro" rows={3} maxLength={300} placeholder="프로필에 보이는 소개예요" value={v.intro} onChange={(e) => set("intro", e.target.value)} className={input} />
        </div>
      </Section>

      {error && (
        <p role="alert" className="text-lamp-ink">
          {error}
        </p>
      )}
      <div className="sticky bottom-0 -mx-4 flex items-center gap-4 border-t border-line bg-ink px-4 py-3 md:static md:mx-0 md:border-0 md:px-0">
        <button type="submit" disabled={saving} className="h-12 flex-1 rounded-xl bg-brand px-6 font-semibold text-white disabled:opacity-50 md:flex-none">
          {saving ? "저장하는 중…" : submitLabel}
        </button>
        {saved && !next && (
          <p role="status" className="text-sm text-mist">
            저장했어요.
          </p>
        )}
      </div>
    </form>
  );
}
