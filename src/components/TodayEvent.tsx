"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { activitiesFor, dayNumber, EVENT_START, formatKoreanDate, todayKST } from "@/lib/events";
import Avatar from "./Avatar";
import CharacterForm from "./CharacterForm";
import DateCards from "./DateCards";
import { usePlayer } from "./PlayerProvider";

type People = Record<string, { name: string; imageUrl: string | null }>;

export default function TodayEvent({ people, devReset }: { people: People; devReset: boolean }) {
  const { player, refresh } = usePlayer();
  const [date, setDate] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsHeroine, setNeedsHeroine] = useState(false);
  // 선택지 대신 직접 하는 말·행동
  const [custom, setCustom] = useState("");

  // 날짜는 브라우저에서 계산 (서버 렌더와 자정 경계가 어긋나지 않게)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setDate(todayKST()), [player?.dayOffset]);

  if (!date || !player) return <p className="text-mist">불러오는 중…</p>;
  if (date < EVENT_START) return <p className="text-mist">이벤트는 12월 1일부터 시작해요.</p>;

  const day = player.days[date];
  const n = dayNumber(date);

  async function call(url: string, body: unknown, label: string) {
    setBusy(label);
    setError(null);
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setError(data.error ?? "문제가 생겼어요. 다시 시도해 주세요.");
    await refresh();
    setBusy(null);
    return res.ok ? data : null;
  }

  async function choose(i: number | string) {
    // 화면에 떠 있는 이벤트의 날짜를 같이 보낸다 (그사이 공용 날짜가 넘어가도 이 이벤트로 처리)
    const data = await call("/api/events/choose", typeof i === "number" ? { choice: i, date } : { custom: i, date }, "choose");
    if (data?.needsHeroine) setNeedsHeroine(true);
    if (data) setCustom("");
  }

  // 히로인 저장은 /api/characters가 이벤트 연결까지 한 번에 하고, 성공했을 때만 여기로 온다
  async function heroineSaved() {
    setNeedsHeroine(false);
    await refresh();
  }

  const who = day?.encounter.characterId ? people[day.encounter.characterId] : null;
  const heroineId = day?.heroineId;
  // 새 인연을 아직 안 만든 이벤트 (최근 3일). 날짜가 넘어가거나 새로고침해도 원래 이벤트로 이어서 만든다
  const heroineDate =
    Object.keys(player.days)
      .filter((d) => {
        const r = player.days[d];
        const age = (Date.parse(date) - Date.parse(d)) / 86_400_000;
        return age >= 0 && age <= 3 && r.result && r.result !== "bad" && !r.encounter.characterId && !r.heroineId;
      })
      .sort()
      .pop() ?? (needsHeroine ? date : null);
  const heroineDay = heroineDate ? player.days[heroineDate] : null;
  const showHeroineModal = !!heroineDate;

  return (
    <>
      <DateCards today={date} />
      <header>
        <p className="text-sm text-mist">
          {formatKoreanDate(date)} · {n}일차
        </p>
        <h1 className="mt-2 font-serif text-3xl sm:text-4xl">{day ? day.encounter.title : "오늘은 뭘 할까요?"}</h1>
      </header>

      {!day && (
        <section className="mt-8">
          <p className="text-mist">오늘 고른 하루에 따라 만나는 사람이 달라져요. 하루에 한 번만 고를 수 있어요.</p>
          <ul className="mt-6 grid gap-3">
            {activitiesFor(date).map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => call("/api/events/start", { activity: a.id }, a.id)}
                  className="w-full rounded-2xl border border-line p-5 text-left hover:border-paper disabled:opacity-50"
                >
                  <span className="block text-lg font-semibold">{a.label}</span>
                  <span className="mt-1 block text-sm text-mist">{busy === a.id ? "…" : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {day && (
        <section className="mt-8">
          <p className="font-serif text-lg leading-[1.9] whitespace-pre-wrap">{day.encounter.scene}</p>

          {day.chosen === undefined ? (
            <ul className="mt-8 grid gap-3">
              {day.encounter.choices.map((c, i) => (
                <li key={i}>
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => choose(i)}
                    className="w-full rounded-2xl border border-line px-5 py-4 text-left hover:border-paper disabled:opacity-50"
                  >
                    {c.text}
                  </button>
                </li>
              ))}
              <li>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (custom.trim().length >= 2) choose(custom.trim());
                  }}
                  className="flex gap-2"
                >
                  <label htmlFor="custom-choice" className="sr-only">
                    직접 말하기
                  </label>
                  <input
                    id="custom-choice"
                    value={custom}
                    onChange={(e) => setCustom(e.target.value.slice(0, 120))}
                    disabled={!!busy}
                    placeholder="직접 말하기 (예: 어 잠만 저 포스터에 있는분이에요?)"
                    className="h-12 min-w-0 flex-1 rounded-2xl border border-line bg-transparent px-4 text-sm focus:border-paper focus:outline-none disabled:opacity-50"
                  />
                  <button type="submit" disabled={!!busy || custom.trim().length < 2} className="h-12 shrink-0 rounded-2xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-40">
                    {busy === "choose" && custom ? "…" : "말하기"}
                  </button>
                </form>
              </li>
            </ul>
          ) : (
            <div className="mt-8 rounded-2xl bg-ink-raised p-5">
              <p className="text-sm text-mist">내 선택</p>
              <p className="mt-1">{day.encounter.choices[day.chosen].text}</p>
              <p className="mt-5 font-serif text-lg leading-[1.9]">{day.outcome}</p>
              <Result day={day} who={who} heroineId={heroineId} follow={(day.encounter.characterId ?? heroineId) ? player.follows[(day.encounter.characterId ?? heroineId)!]?.status : undefined} />
            </div>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="mt-6 text-lamp-ink">
          {error}
        </p>
      )}

      {devReset && day && (
        <button
          type="button"
          onClick={async () => {
            await fetch("/api/events/start", { method: "DELETE" });
            setNeedsHeroine(false);
            refresh();
          }}
          className="mt-12 text-sm text-mist underline underline-offset-4"
        >
          테스트용: 오늘 이벤트 다시 하기
        </button>
      )}

      {showHeroineModal && (
        <div role="dialog" aria-modal="true" aria-labelledby="new-heroine" className="fixed inset-0 z-40 overflow-y-auto bg-ink/90 backdrop-blur">
          <div className="mx-auto max-w-2xl px-5 py-10 sm:px-8">
            <p className="text-sm text-lamp-ink">새로운 인연</p>
            <h2 id="new-heroine" className="mt-2 font-serif text-3xl">오늘 만난 사람은 누구였을까요</h2>
            {heroineDay?.encounter.heroineHint && <p className="mt-3 text-mist">{heroineDay.encounter.heroineHint}</p>}
            <p className="mt-2 mb-8 text-sm text-mist">직접 설정하거나, AI 세팅으로 한 번에 만들 수 있어요.</p>
            <CharacterForm fromEvent eventDate={heroineDate ?? undefined} onSaved={heroineSaved} />
          </div>
        </div>
      )}
    </>
  );
}

function Result({
  day,
  who,
  heroineId,
  follow,
}: {
  day: NonNullable<ReturnType<typeof usePlayer>["player"]>["days"][string];
  who: { name: string; imageUrl: string | null } | null;
  heroineId?: string;
  /** 실제 서버의 팔로우 상태 (결과 문구가 아니라 이걸로 맞팔 여부를 보여 준다) */
  follow?: string;
}) {
  const id = day.encounter.characterId ?? heroineId;
  if (day.result === "bad" || !id) {
    return null;
  }
  const mutual = follow === "mutual";
  return (
    <div className="mt-6 flex items-center gap-4 border-t border-line pt-5">
      {who && <Avatar name={who.name} id={id} imageUrl={who.imageUrl} size={48} />}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{mutual ? `${who?.name ?? "새 인연"}님과 맞팔이 됐어요` : `${who?.name ?? "새 인연"}님을 알게 됐어요`}</p>
      </div>
      <Link href={mutual ? `/dm/${id}` : `/characters/${id}`} className="grid h-11 place-items-center rounded-xl bg-brand px-4 font-semibold text-white">
        {mutual ? "DM 보내기" : "프로필"}
      </Link>
    </div>
  );
}
