import { FACE_TYPES, STAT_LABEL, type Compat, type IdealType, type Stats } from "@/lib/compat";

const PREF_TONE: Record<string, string> = { "만 본다": "text-lamp font-semibold", 우선한다: "text-paper font-semibold", "있으면 좋다": "text-paper", "중요하지 않다": "text-mist" };

/** 캐릭터의 이상형 표와 나와의 궁합 */
export default function IdealCard({ name, ideal, compat }: { name: string; ideal: IdealType; compat: Compat | null }) {
  const faces = FACE_TYPES.map((t) => [t, ideal.faces[t]] as const).sort((a, b) => b[1] - a[1]);
  return (
    <section aria-labelledby="ideal-h" className="mt-8 rounded-2xl border border-line px-5 py-5">
      <h2 id="ideal-h" className="font-semibold">{name}님의 이상형</h2>
      <p className="mt-1 text-sm text-mist">{ideal.note}</p>
      <div className="mt-5 grid gap-8 sm:grid-cols-2">
        <table className="w-full text-sm">
          <caption className="mb-2 text-left text-mist">끌리는 얼굴상</caption>
          <tbody>
            {faces.map(([t, v], i) => (
              <tr key={t} className="border-t border-line/60">
                <th scope="row" className="w-20 py-1.5 text-left font-normal">{t}</th>
                <td className="py-1.5">
                  <div className="h-1.5 rounded-full bg-line" aria-hidden>
                    <div className={`h-full rounded-full ${i < 2 && v >= 70 ? "bg-lamp" : "bg-mist"}`} style={{ width: `${v}%` }} />
                  </div>
                </td>
                <td className="w-10 py-1.5 text-right tabular-nums">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div>
          <table className="w-full text-sm">
            <caption className="mb-2 text-left text-mist">사람 볼 때 따지는 것</caption>
            <tbody>
              {(Object.keys(STAT_LABEL) as (keyof Stats)[]).map((k) => (
                <tr key={k} className="border-t border-line/60">
                  <th scope="row" className="w-20 py-1.5 text-left font-normal">{STAT_LABEL[k]}</th>
                  <td className={`py-1.5 ${PREF_TONE[ideal.prefs[k]]}`}>{ideal.prefs[k]}</td>
                  <td className="w-12 py-1.5 text-right text-mist tabular-nums">{ideal.priorities[k]}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm">
            <span className="text-mist">좋아하는 분위기</span> {ideal.moods.join(", ")}
          </p>
          <p className="mt-1 text-sm">
            <span className="text-mist">연애 상대</span> {ideal.interestedIn.join(", ")}
          </p>
        </div>
      </div>

      {compat && (
        <div className="mt-6 border-t border-line pt-5">
          <p className="font-semibold">
            나와의 궁합 <span className="ml-1 text-2xl tabular-nums text-lamp">{compat.score}</span>
            <span className="ml-2 text-sm font-normal text-mist">{compat.verdict}</span>
          </p>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
            <div className="rounded-xl bg-ink-raised py-2.5">
              <dt className="text-xs text-mist">얼굴상 일치</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{compat.romance ? compat.faceMatch : "—"}</dd>
            </div>
            <div className="rounded-xl bg-ink-raised py-2.5">
              <dt className="text-xs text-mist">내 수준 (상대 기준)</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">
                {compat.perceived} <span className="text-mist">/ {compat.theirs}</span>
              </dd>
            </div>
            <div className="rounded-xl bg-ink-raised py-2.5">
              <dt className="text-xs text-mist">호감도 상승</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">×{compat.boost}</dd>
            </div>
          </dl>
          {compat.ignoreChance > 0 && <p className="mt-3 text-sm text-mist">지금 수준이면 DM을 보내도 {Math.round(compat.ignoreChance * 100)}% 확률로 읽씹당해요.</p>}
        </div>
      )}
    </section>
  );
}
