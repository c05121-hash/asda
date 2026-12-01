"use client";

import Link from "next/link";
import { FACE_TYPES, FEATURES, MOODS, STAT_LABEL, type Stats } from "@/lib/compat";
import Avatar from "./Avatar";
import { ChartIcon, HeartIcon, WalletIcon } from "./icons";
import { usePlayer } from "./PlayerProvider";

export type PersonRef = { name: string; imageUrl: string | null };

function Bar({ value, strong }: { value: number; strong?: boolean }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-ink-raised" aria-hidden>
      <div className={`h-full rounded-full ${strong ? "bg-lamp" : "bg-paper/35"}`} style={{ width: `${value}%` }} />
    </div>
  );
}

/** 이름 | 막대 | 숫자 표 */
function ScoreTable({ caption, rows, highlight = 0 }: { caption?: string; rows: [string, number][]; highlight?: number }) {
  return (
    <table className="w-full text-sm">
      {caption && <caption className="mb-1 text-left text-xs font-semibold text-mist">{caption}</caption>}
      <tbody>
        {rows.map(([label, v], i) => (
          <tr key={label}>
            <th scope="row" className="w-28 py-1.5 pr-3 text-left font-normal">
              {label}
            </th>
            <td className="py-1.5">
              <Bar value={v} strong={i < highlight} />
            </td>
            <td className="w-10 py-1.5 text-right tabular-nums">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-6 md:px-0">
      <h2 className="flex items-center gap-2 font-semibold">
        {icon}
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** 내 상태: 얼굴상 분석, 수준, 돈, 연애 */
export default function MyStatus({ people }: { people: Record<string, PersonRef> }) {
  const { player, refresh } = usePlayer();
  if (!player?.profile) return <p className="py-16 text-center text-mist">불러오는 중…</p>;
  const p = player;
  const face = p.face;
  const typeRows = face ? FACE_TYPES.map((t) => [t, face.types[t]] as [string, number]).sort((a, b) => b[1] - a[1]) : [];

  async function breakUp(id: string) {
    await fetch(`/api/relationship/${id}`, { method: "DELETE" });
    refresh();
  }

  return (
    <>
      <Section icon={<span className="grid size-5 place-items-center rounded-full border border-paper text-[11px]">상</span>} title="내 얼굴상">
        {face ? (
          <>
            <p className="text-sm">
              <span className="font-semibold">{typeRows.slice(0, 2).map(([t]) => t).join(" + ")}</span>
              <span className="text-mist"> · {face.summary}</span>
            </p>
            <div className="mt-4 grid gap-6 sm:grid-cols-2">
              <ScoreTable caption="얼굴상" rows={typeRows} highlight={2} />
              <div className="space-y-5">
                <ScoreTable caption="이목구비" rows={FEATURES.map((f) => [f, face.features[f]])} />
                <ScoreTable caption="분위기" rows={MOODS.map((m) => [m, face.moods[m]] as [string, number]).sort((a, b) => b[1] - a[1])} highlight={2} />
              </div>
            </div>
            <p className="mt-4 text-xs text-mist">게임 안에서만 쓰는 추정치예요. 사람의 가치를 매기는 기준이 아니에요.</p>
          </>
        ) : (
          <p className="text-sm text-mist">
            <Link href="/me/edit" className="font-semibold text-paper underline underline-offset-4">
              프로필 사진
            </Link>
            을 올리면 고양이상·여우상·강아지상 같은 얼굴상과 이목구비, 분위기를 수치로 정리해 드려요.
          </p>
        )}
      </Section>

      <Section icon={<ChartIcon className="size-5" />} title="내 수준">
        <p className="mb-3 text-sm text-mist">상대는 자기 취향대로 이 항목들을 따져요. 차이가 크면 맞팔을 안 해 주거나 읽씹해요. 무엇을 보는지는 대화하며 알아내야 해요.</p>
        <ScoreTable rows={[...(Object.keys(STAT_LABEL) as (keyof Stats)[]).map((k) => [STAT_LABEL[k], p.stats[k]] as [string, number]), ["종합", p.level], ["평판", p.reputation]]} />
      </Section>

      <Section icon={<WalletIcon className="size-5" />} title="돈과 일">
        <dl className="grid grid-cols-3 gap-2 text-sm">
          {(
            [
              ["게임 머니", `${(p.money ?? 0).toLocaleString("ko-KR")}만 원`],
              ["직장", p.job ? `${p.job.company}` : "없음"],
              ["기부", `${p.donated.toLocaleString("ko-KR")}만 원`],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="rounded-xl bg-ink-raised px-3 py-2.5">
              <dt className="text-xs text-mist">{k}</dt>
              <dd className="mt-0.5 truncate font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {p.investments.length > 0 && (
          <ul className="mt-3 divide-y divide-line text-sm">
            {p.investments.map((i) => (
              <li key={i.id} className="flex justify-between py-2">
                <span>{i.name}</span>
                <span className={`tabular-nums ${i.value >= i.principal ? "" : "text-lamp-ink"}`}>
                  {i.value.toLocaleString("ko-KR")}만 원 ({i.value >= i.principal ? "+" : ""}
                  {Math.round(((i.value - i.principal) / i.principal) * 100)}%)
                </span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/search" className="mt-3 inline-block text-sm font-semibold">
          누리에서 취직·투자·여행 예약하기
        </Link>
      </Section>

      <Section icon={<HeartIcon className="size-5" />} title="연애">
        {p.partners.length === 0 ? (
          <p className="text-sm text-mist">아직 연인이 없어요. 호감도가 충분히 오른 사람에게 고백해 보세요.</p>
        ) : (
          <ul className="space-y-2">
            {p.partners.map((id) => (
              <li key={id} className="flex items-center gap-3">
                <Avatar name={people[id]?.name ?? "?"} id={id} imageUrl={people[id]?.imageUrl ?? null} size={44} />
                <Link href={`/dm/${id}`} className="flex-1 text-sm font-semibold">
                  {people[id]?.name ?? "연인"}
                  <span className="ml-2 font-normal text-mist">호감도 {p.affinity[id] ?? 0}</span>
                </Link>
                <button type="button" onClick={() => breakUp(id)} className="h-8 rounded-lg bg-ink-raised px-3 text-sm font-semibold">
                  헤어지기
                </button>
              </li>
            ))}
          </ul>
        )}
        {p.partners.length > 1 && <p className="mt-3 text-sm text-lamp-ink">연인이 {p.partners.length}명이에요. 매일 들킬 확률이 커져요.</p>}
      </Section>
    </>
  );
}
