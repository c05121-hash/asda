"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { CharacterInput } from "@/lib/characters";
import type { Look } from "@/lib/lookTypes";
import AppearanceEditor from "./look/AppearanceEditor";

type Props = {
  initial?: CharacterInput & { id: string };
  /** 이벤트에서 만난 새 히로인 만들기: AI 세팅이 오늘 이벤트 맥락을 쓰고, 저장 후 콜백 */
  fromEvent?: boolean;
  /** 이벤트에서 만난 사람이면 그 이벤트 날짜. 저장할 때 같이 보내서 서버가 한 번에 이벤트에 잇는다 */
  eventDate?: string;
  onSaved?: (id: string) => void;
};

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
  imageUrl: null,
  imageStyle: "realistic",
  age: 22,
  job: "",
  hobbies: [],
  gender: "여성",
};

type TextKey = Exclude<keyof CharacterInput, "tags" | "visibility" | "isAdult" | "imageUrl" | "imageStyle" | "age" | "job" | "hobbies" | "gender">;
const FIELDS: { key: TextKey; label: string; hint: string; max: number; rows?: number; required?: boolean }[] = [
  { key: "name", label: "이름", hint: "", max: 30, required: true },
  { key: "tagline", label: "한 줄 소개", hint: "", max: 60, required: true },
  { key: "description", label: "인물 소개", hint: "", max: 1000, rows: 4 },
  { key: "personality", label: "성격", hint: "", max: 1000, rows: 3 },
  { key: "speechStyle", label: "말투", hint: "존댓말·반말, 자주 쓰는 표현 등", max: 500, rows: 2 },
  { key: "scenario", label: "상황", hint: "대화가 시작되는 장소와 둘의 관계", max: 1000, rows: 3 },
  { key: "greeting", label: "첫 인사", hint: "대화방을 열면 캐릭터가 먼저 하는 말이에요. 행동은 (괄호) 안에 써요.", max: 1000, rows: 3, required: true },
  { key: "exampleDialogues", label: "예시 대화", hint: "사용자: … / 캐릭터 이름: … 형식으로 두세 번 주고받기", max: 2000, rows: 4 },
];

export default function CharacterForm({ initial, fromEvent, eventDate, onSaved }: Props) {
  const router = useRouter();
  const [v, setV] = useState<CharacterInput>(initial ?? EMPTY);
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [hobbies, setHobbies] = useState((initial?.hobbies ?? []).join(", "));
  const [concept, setConcept] = useState("");
  const [settingUp, setSettingUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  // 외형 데이터(체형·얼굴·머리·패션·촬영 습관). 없으면 프로필 이미지를 만들 때 자동으로 정한다
  const [look, setLook] = useState<Look | null>(null);
  const initialId = initial?.id;
  useEffect(() => {
    if (!initialId) return;
    fetch(`/api/looks/${initialId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      // 불러오는 사이 사용자가 이미 고치기 시작했으면 덮어쓰지 않는다
      .then((d) => d?.look && setLook((prev) => prev ?? d.look))
      .catch(() => {});
  }, [initialId]);

  // 지금 그리고 있는 작업 (취소하면 비운다)
  const drawJob = useRef<string | null>(null);
  async function cancelDraw() {
    const id = drawJob.current;
    drawJob.current = null;
    setDrawing(false);
    setImageError("만들기를 취소했어요.");
    if (id) await fetch(`/api/avatars?job=${id}`, { method: "DELETE" }).catch(() => {});
  }

  async function drawAvatar(src: CharacterInput = v, srcLook: Look | null = look) {
    setDrawing(true);
    setImageError(null);
    // 서버는 작업만 시작하고 바로 답한다. 그림은 몇 분 걸릴 수 있으니 몇 초마다 확인한다
    // (요청 하나를 몇 분씩 붙잡지 않아서, 휴대폰 화면이 꺼지거나 연결이 잠깐 끊겨도 실패하지 않는다)
    const res = await fetch("/api/avatars", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        style: "realistic",
        name: src.name,
        tagline: src.tagline,
        description: src.description,
        personality: src.personality,
        scenario: src.scenario,
        gender: src.gender,
        age: src.age,
        job: src.job || undefined,
        hobbies: (src === v ? hobbies.split(",") : src.hobbies ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 5),
        look: srcLook ?? undefined,
        matchMe: Boolean(fromEvent),
      }),
    }).catch((err: unknown) => (err instanceof Error ? err : new Error(String(err))));
    if (res instanceof Error) {
      setDrawing(false);
      return setImageError("연결이 끊겼어요. 다시 만들어 주세요.");
    }
    const started = await res.json().catch(() => ({}));
    if (!res.ok || !started.job) {
      setDrawing(false);
      return setImageError(started.error ?? "이미지를 만들지 못했어요. 다시 시도해 주세요.");
    }
    // 작업 확인: 3초마다, 최대 15분. 잠깐 연결이 끊겨도 계속 확인한다
    let data: { state?: string; url?: string; look?: Look; error?: string } = {};
    drawJob.current = started.job;
    const until = Date.now() + 15 * 60_000;
    while (Date.now() < until && drawJob.current === started.job) {
      await new Promise((r) => setTimeout(r, 3000));
      const r = await fetch(`/api/avatars?job=${started.job}`, { cache: "no-store" }).catch(() => null);
      if (!r) continue; // 연결이 잠깐 끊김: 다음에 다시 확인
      data = await r.json().catch(() => ({}));
      if (data.state && data.state !== "running") break;
    }
    if (drawJob.current !== started.job) return; // 사용자가 취소했다
    drawJob.current = null;
    setDrawing(false);
    if (data.state !== "done" || !data.url) return setImageError(data.error ?? "그리는 데 너무 오래 걸려요. 잠시 후 다시 만들어 주세요.");
    const doneLook = data.look;
    const url = data.url;
    setV((prev) => ({ ...prev, imageUrl: url }));
    // 그리는 동안 사용자가 외형을 고쳤으면 그 수정을 지킨다. 기준 이미지는 고친 외형과 안 맞으니 비워 두고 다음에 그릴 때 새로 만든다
    if (doneLook)
      setLook((cur) => {
        if (!cur) return doneLook;
        const key = (l: Look | null) => (l ? JSON.stringify([l.body, l.face, l.hair, l.fashion]) : "");
        return key(cur) === key(srcLook) ? doneLook : { ...cur, identity: {} };
      });
  }

  // AI 세팅: 설정 전체를 AI가 채운다. 프로필 이미지는 사용자가 '이미지 만들기'를 누를 때만 그린다
  async function aiSetup() {
    setSettingUp(true);
    setError(null);
    const res = await fetch("/api/characters/ai-setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fromEvent: Boolean(fromEvent), eventDate, concept: concept || undefined, gender: v.gender }),
    });
    const data = await res.json().catch(() => ({}));
    setSettingUp(false);
    if (!res.ok) return setError(data.error ?? "AI 세팅에 실패했어요.");
    const { look: nextLook, ...fields } = data as Partial<CharacterInput> & { look?: Look | null };
    const next: CharacterInput = { ...v, ...fields, imageUrl: null };
    setV(next);
    setLook(nextLook ?? null);
    setTags((fields.tags ?? []).join(", "));
    setHobbies((fields.hobbies ?? []).join(", "));
    // 이미지는 자동으로 그리지 않는다 (사용자가 설정을 확인·수정한 뒤 직접 누른다)
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = {
      ...v,
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5),
      hobbies: hobbies.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5),
      ...(look ? { look } : {}),
      ...(!initial && eventDate ? { eventDate } : {}),
    };
    const res = await fetch(initial ? `/api/characters/${initial.id}` : "/api/characters", {
      method: initial ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return setError(data.error ?? "저장하지 못했어요. 다시 시도해 주세요.");
    if (onSaved) return onSaved(data.id);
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

  const input = "w-full rounded-xl border border-line bg-ink-raised px-4 py-3 leading-relaxed placeholder:text-mist/60 focus:border-paper focus:outline-none";

  return (
    <form onSubmit={onSubmit} className="space-y-7">
      {!initial && (
        <div className="rounded-2xl border border-paper/50 p-4">
          <p className="font-medium">AI 세팅</p>
          <p id="concept-hint" className="mt-1 text-sm text-mist">
            {fromEvent
              ? "오늘 만난 상황을 바탕으로 AI가 이름, 성격, 말투, 외모를 채워요. 원하는 점을 적으면 그대로 반영해요. 프로필 사진은 확인한 뒤 아래에서 직접 만들어요."
              : "어떤 캐릭터인지 자유롭게 서술하면, 적은 내용은 그대로 두고 나머지를 거기에 맞춰 채워요. 외모(키, 몸무게, 몸매, 가슴 사이즈, 머리)도 적은 대로 들어가요."}
          </p>
          <textarea
            aria-label="캐릭터 서술"
            aria-describedby="concept-hint"
            value={concept}
            onChange={(e) => setConcept(e.target.value)}
            maxLength={2000}
            rows={5}
            placeholder={"예: 이름은 한서윤, 27살 여자. 밤마다 라디오를 진행하는 DJ. 겉으론 차갑고 무심한데 친해지면 장난이 많다. 반말을 섞어 쓰고 말끝을 흐린다.\n키 168, 몸무게 52, 몸매 좋음, 75C. 검은 긴 생머리에 앞머리 없음."}
            className="mt-3 w-full rounded-xl border border-line bg-ink-raised px-4 py-3 leading-relaxed placeholder:text-mist/60 focus:border-paper focus:outline-none"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-xs text-mist">{concept.length}/2000</span>
            <button type="button" onClick={aiSetup} disabled={settingUp || drawing} className="h-11 rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-50">
              {settingUp ? "AI가 설정 중…" : concept.trim() ? "서술대로 완성" : "AI 세팅"}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-[6rem_1fr] gap-4">
        <div>
          <label htmlFor="age" className="font-medium">나이</label>
          <input id="age" type="number" inputMode="numeric" min={19} max={99} value={v.age ?? ""} onChange={(e) => setV({ ...v, age: Number(e.target.value) })} className={`mt-2 ${input}`} />
        </div>
        <div>
          <label htmlFor="job" className="font-medium">직업</label>
          <input id="job" maxLength={40} value={v.job ?? ""} onChange={(e) => setV({ ...v, job: e.target.value })} className={`mt-2 ${input}`} />
        </div>
      </div>
      <p className="-mt-4 text-sm text-mist">등장인물은 모두 만 19세 이상이어야 해요.</p>
      <div>
        <label htmlFor="hobbies" className="font-medium">취미</label>
        <input id="hobbies" value={hobbies} onChange={(e) => setHobbies(e.target.value)} placeholder="쉼표로 구분" className={`mt-2 ${input}`} />
      </div>

      {FIELDS.map((f) => (
        <div key={f.key}>
          <label htmlFor={f.key} className="flex items-baseline justify-between gap-4">
            <span className="font-medium">
              {f.label}
              {f.required && <span className="ml-1 text-lamp-ink" aria-hidden>*</span>}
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

      <details className="rounded-2xl border border-line px-4 py-3" open={Boolean(initial)}>
        <summary className="cursor-pointer font-medium">외형 설정 (선택)</summary>
        <p className="mt-1 mb-4 text-sm text-mist">키·체형·얼굴·머리·패션·사진 찍는 습관을 정해요. 비워 두면 나이와 직업, 취미에 맞게 자동으로 정하고, 모든 사진이 같은 사람으로 나오도록 기준 이미지를 만들어요.</p>
        <AppearanceEditor
          value={look}
          onChange={setLook}
          characterId={initial?.id}
          basics={{
            name: v.name,
            age: v.age,
            gender: v.gender,
            job: v.job,
            hobbies: hobbies.split(",").map((t) => t.trim()).filter(Boolean),
            description: v.description,
            personality: v.personality,
            imageStyle: v.imageStyle,
          }}
        />
      </details>

      <fieldset>
        <legend className="font-medium">프로필 이미지</legend>
        <p className="mt-1 text-sm text-mist">외형 설정으로 얼굴 기준 사진을 먼저 만들고, 그 얼굴로 평소 찍을 법한 프로필 사진을 만들어요. 마음에 들 때까지 다시 만들 수 있어요.</p>
        <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-start">
          <div className="relative aspect-square w-40 shrink-0 overflow-hidden rounded-2xl border border-line bg-ink-raised">
            {v.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- 생성 이미지 미리보기
              <img src={v.imageUrl} alt="생성된 프로필 이미지" className={`size-full object-cover ${drawing ? "opacity-40" : ""}`} />
            ) : (
              <span className="grid size-full place-items-center px-4 text-center text-sm text-mist">
                {drawing ? "" : "아직 이미지가 없어요"}
              </span>
            )}
            {drawing && (
              <span className="absolute inset-0 grid place-items-center text-sm" role="status">
                그리는 중…
              </span>
            )}
          </div>
          <div className="flex-1 space-y-4">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="성별">
              {(["여성", "남성"] as const).map((g) => (
                <label key={g} className={`cursor-pointer rounded-xl border px-4 py-3 text-center ${v.gender === g ? "border-paper text-paper" : "border-line text-mist"}`}>
                  <input type="radio" name="gender" checked={v.gender === g} onChange={() => setV({ ...v, gender: g })} className="sr-only" />
                  {g}
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={() => drawAvatar()}
              disabled={drawing || !v.name.trim() || !v.tagline.trim()}
              className="h-11 w-full rounded-xl border border-paper px-4 text-lamp-ink disabled:border-line disabled:text-mist"
            >
              {drawing ? "만드는 중… (1~3분, 화면이 꺼져도 돼요)" : v.imageUrl ? "다시 만들기" : "이미지 만들기"}
            </button>
            {drawing && (
              <button type="button" onClick={cancelDraw} className="mt-2 h-10 w-full rounded-xl px-4 text-sm text-mist hover:text-paper">
                취소
              </button>
            )}
            {!v.name.trim() || !v.tagline.trim() ? (
              <p className="text-sm text-mist">이름과 한 줄 소개를 먼저 채워 주세요.</p>
            ) : null}
            {imageError && <p role="alert" className="text-sm text-lamp-ink">{imageError}</p>}
          </div>
        </div>
      </fieldset>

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
            <label key={val} className={`cursor-pointer rounded-xl border p-4 ${v.visibility === val ? "border-paper" : "border-line"}`}>
              <input type="radio" name="visibility" value={val} checked={v.visibility === val} onChange={() => setV({ ...v, visibility: val })} className="sr-only" />
              <span className="block font-medium">{label}</span>
              <span className="mt-1 block text-sm text-mist">{desc}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-4">
        <input type="checkbox" checked={v.isAdult} onChange={(e) => setV({ ...v, isAdult: e.target.checked })} className="mt-1 size-4 accent-[var(--brand)]" />
        <span>
          <span className="block font-medium">성인 전용(19+)</span>
          <span className="mt-1 block text-sm text-mist">성인 간의 성적 표현을 허용해요. 19세 이상 확인을 거친 사람만 볼 수 있어요. 등장인물은 모두 성인이어야 해요.</span>
        </span>
      </label>

      {error && <p role="alert" className="text-lamp-ink">{error}</p>}

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button type="submit" disabled={saving || drawing} className="h-12 rounded-xl bg-brand px-6 font-semibold text-white disabled:opacity-50">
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
