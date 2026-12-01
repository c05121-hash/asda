"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FACE_TYPES, FEATURES, MOODS, STAT_LABEL, type Stats } from "@/lib/compat";
import { timeAgo } from "@/lib/chatIndex";
import Avatar from "./Avatar";
import { usePlayer } from "./PlayerProvider";

export type PersonRef = { name: string; imageUrl: string | null };

const DAY = 24 * 60 * 60 * 1000;

function Bar({ value, strong }: { value: number; strong?: boolean }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-line" aria-hidden>
      <div className={`h-full rounded-full ${strong ? "bg-lamp" : "bg-mist"}`} style={{ width: `${value}%` }} />
    </div>
  );
}

/** 이름 | 막대 | 숫자 표 */
function ScoreTable({ caption, rows, highlight = 0 }: { caption: string; rows: [string, number][]; highlight?: number }) {
  return (
    <table className="w-full text-sm">
      <caption className="mb-2 text-left font-semibold">{caption}</caption>
      <tbody>
        {rows.map(([label, v], i) => (
          <tr key={label} className="border-t border-line/60">
            <th scope="row" className="w-28 py-2 pr-3 text-left font-normal text-mist">
              {label}
            </th>
            <td className="py-2">
              <Bar value={v} strong={i < highlight} />
            </td>
            <td className="w-12 py-2 text-right tabular-nums">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function MySns({ people }: { people: Record<string, PersonRef> }) {
  const { player, refresh } = usePlayer();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [caption, setCaption] = useState("");
  const [kind, setKind] = useState<"post" | "story">("post");
  const [now] = useState(() => Date.now());
  const photoRef = useRef<HTMLInputElement>(null);
  const postRef = useRef<HTMLInputElement>(null);

  const unread = player?.notifications.filter((n) => !n.read).length ?? 0;
  // 알림을 본 뒤 읽음 처리
  useEffect(() => {
    if (!unread) return;
    const t = setTimeout(() => {
      fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ readNotifications: true }) }).then(() => refresh());
    }, 4000);
    return () => clearTimeout(t);
  }, [unread, refresh]);

  // 올린 뒤 반응이 천천히 들어오므로 잠깐 동안 다시 불러온다
  const [polling, setPolling] = useState(0);
  useEffect(() => {
    if (!polling) return;
    const t = setInterval(refresh, 5000);
    const stop = setTimeout(() => setPolling(0), 60_000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [polling, refresh]);

  if (!player?.profile) return null;

  async function upload(url: string, form: FormData, label: string) {
    setBusy(label);
    setError(null);
    const res = await fetch(url, { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setError(data.error ?? "올리지 못했어요.");
    await refresh();
    setPolling(Date.now());
  }

  function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const form = new FormData();
    form.set("file", f);
    form.set("consent", consent ? "yes" : "no");
    upload("/api/me/photo", form, "photo");
  }

  function onPost(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const form = new FormData();
    form.set("file", f);
    form.set("caption", caption);
    form.set("kind", kind);
    upload("/api/me/posts", form, "post");
    setCaption("");
  }

  async function togglePublic() {
    await fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isPublic: !player!.isPublic }) });
    refresh();
  }

  async function breakUp(id: string) {
    await fetch(`/api/relationship/${id}`, { method: "DELETE" });
    refresh();
  }

  const p = player;
  const charFollowers = Object.values(p.follows).filter((f) => f.status === "mutual" || f.status === "follower" || f.status === "request_in").length;
  const following = Object.values(p.follows).filter((f) => f.status === "mutual" || f.status === "requested").length;
  const stories = p.stories.filter((s) => now - s.at < DAY);
  const face = p.face;
  const typeRows = face ? FACE_TYPES.map((t) => [t, face.types[t]] as [string, number]).sort((a, b) => b[1] - a[1]) : [];

  return (
    <div className="space-y-14">
      {/* 프로필 머리 */}
      <section>
        <div className="flex items-center gap-6">
          <button type="button" onClick={() => photoRef.current?.click()} disabled={!consent || busy !== null} className="relative shrink-0 rounded-full disabled:cursor-not-allowed" aria-label="프로필 사진 바꾸기">
            <Avatar name={p.profile!.nickname} id="me" imageUrl={p.avatarUrl} size={88} />
            {busy === "photo" && <span className="absolute inset-0 grid place-items-center rounded-full bg-ink/70 text-xs">분석 중…</span>}
          </button>
          <dl className="grid flex-1 grid-cols-3 text-center">
            <div className="flex flex-col-reverse">
              <dt className="text-xs text-mist">게시물</dt>
              <dd className="text-lg font-semibold">{p.posts.length}</dd>
            </div>
            <div className="flex flex-col-reverse">
              <dt className="text-xs text-mist">팔로워</dt>
              <dd className="text-lg font-semibold">{(p.crowdFollowers + charFollowers).toLocaleString("ko-KR")}</dd>
            </div>
            <div className="flex flex-col-reverse">
              <dt className="text-xs text-mist">팔로잉</dt>
              <dd className="text-lg font-semibold">{following}</dd>
            </div>
          </dl>
        </div>
        <p className="mt-4 font-semibold">{p.profile!.nickname}</p>
        <p className="text-sm text-mist">{[`${p.profile!.age}세`, p.job?.title ?? p.profile!.job].filter(Boolean).join(" · ")}</p>
        {p.profile!.intro && <p className="mt-1 whitespace-pre-wrap">{p.profile!.intro}</p>}

        <input ref={photoRef} type="file" accept="image/*" className="sr-only" onChange={onPhoto} />
        <label className="mt-4 flex items-start gap-2 text-sm text-mist">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-[var(--lamp)]" />
          <span>본인 얼굴 사진만 올릴게요. 사진은 얼굴상 분석(게임용 수치)에 쓰여요.</span>
        </label>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => photoRef.current?.click()} disabled={!consent || busy !== null} className="grid h-10 flex-1 place-items-center rounded-lg bg-ink-raised text-sm font-semibold disabled:opacity-50">
            {p.avatarUrl ? "프로필 사진 바꾸기" : "프로필 사진 올리기"}
          </button>
          <button type="button" onClick={togglePublic} className="grid h-10 flex-1 place-items-center rounded-lg bg-ink-raised text-sm font-semibold" aria-pressed={!p.isPublic}>
            {p.isPublic ? "공개 계정 · 비공개로 전환" : "비공개 계정 · 공개로 전환"}
          </button>
        </div>
        <p className="mt-2 text-xs text-mist">
          {p.isPublic
            ? "공개 계정은 모르는 사람도 게시물을 봐요. 외모 점수가 높을수록 좋아요, 팔로우, 먼저 오는 DM이 많아져요."
            : "비공개 계정은 맞팔한 사람만 게시물을 봐요. 모르는 사람의 팔로우와 DM이 거의 오지 않아요."}
        </p>
        {error && <p role="alert" className="mt-3 text-sm text-lamp">{error}</p>}
      </section>

      {/* 얼굴상 분석 */}
      <section aria-labelledby="face-h">
        <h2 id="face-h" className="text-lg font-semibold">내 얼굴상</h2>
        {face ? (
          <>
            <p className="mt-2 text-mist">
              <span className="text-paper">{typeRows.slice(0, 2).map(([t]) => t).join(" + ")}</span> · {face.summary}
            </p>
            <div className="mt-5 grid gap-8 sm:grid-cols-2">
              <ScoreTable caption="얼굴상" rows={typeRows} highlight={2} />
              <div className="space-y-8">
                <ScoreTable caption="이목구비" rows={FEATURES.map((f) => [f, face.features[f]])} />
                <ScoreTable caption="분위기" rows={MOODS.map((m) => [m, face.moods[m]] as [string, number]).sort((a, b) => b[1] - a[1])} highlight={2} />
              </div>
            </div>
            <p className="mt-4 text-xs text-mist">게임 안에서만 쓰는 추정치예요. 사람의 가치를 매기는 기준이 아니에요.</p>
          </>
        ) : (
          <p className="mt-2 text-mist">프로필 사진을 올리면 고양이상·여우상·강아지상 같은 얼굴상과 이목구비, 분위기를 수치로 정리해 드려요. 상대의 이상형과 맞으면 호감도가 빨리 올라요.</p>
        )}
      </section>

      {/* 내 수준 */}
      <section aria-labelledby="level-h">
        <h2 id="level-h" className="text-lg font-semibold">내 수준</h2>
        <p className="mt-2 text-mist">상대는 자기 취향대로 이 항목들을 따져요. 수준 차이가 크면 맞팔을 안 해 주거나 읽씹해요.</p>
        <div className="mt-5">
          <ScoreTable
            caption=""
            rows={[...(Object.keys(STAT_LABEL) as (keyof Stats)[]).map((k) => [STAT_LABEL[k], p.stats[k]] as [string, number]), ["종합", p.level], ["평판", p.reputation]]}
          />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-xl bg-ink-raised px-4 py-3">
            <dt className="text-mist">게임 머니</dt>
            <dd className="mt-1 font-semibold tabular-nums">{(p.money ?? 0).toLocaleString("ko-KR")}만 원</dd>
          </div>
          <div className="rounded-xl bg-ink-raised px-4 py-3">
            <dt className="text-mist">직장</dt>
            <dd className="mt-1 font-semibold">{p.job ? `${p.job.company} ${p.job.title}` : "없음"}</dd>
          </div>
          <div className="rounded-xl bg-ink-raised px-4 py-3">
            <dt className="text-mist">기부</dt>
            <dd className="mt-1 font-semibold tabular-nums">{p.donated.toLocaleString("ko-KR")}만 원</dd>
          </div>
        </dl>
        <Link href="/search" className="mt-4 inline-block text-sm text-lamp">
          검색해서 취직·투자·여행 예약하기
        </Link>
      </section>

      {/* 연애 */}
      <section aria-labelledby="love-h">
        <h2 id="love-h" className="text-lg font-semibold">연애</h2>
        {p.partners.length === 0 ? (
          <p className="mt-2 text-mist">아직 연인이 없어요. 호감도 70 이상인 사람에게 고백해 보세요.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {p.partners.map((id) => (
              <li key={id} className="flex items-center gap-3">
                <Avatar name={people[id]?.name ?? "?"} id={id} imageUrl={people[id]?.imageUrl ?? null} size={44} />
                <Link href={`/dm/${id}`} className="flex-1 font-semibold">
                  {people[id]?.name ?? "연인"}
                  <span className="ml-2 text-sm font-normal text-mist">호감도 {p.affinity[id] ?? 0}</span>
                </Link>
                <button type="button" onClick={() => breakUp(id)} className="text-sm text-mist hover:text-paper">
                  헤어지기
                </button>
              </li>
            ))}
          </ul>
        )}
        {p.partners.length > 1 && <p className="mt-3 text-sm text-lamp">연인이 {p.partners.length}명이에요. 매일 들킬 확률이 커져요.</p>}
      </section>

      {/* 알림 */}
      <section aria-labelledby="noti-h">
        <h2 id="noti-h" className="text-lg font-semibold">
          알림 {unread > 0 && <span className="ml-1 rounded-full bg-lamp px-2 py-0.5 text-xs text-ink">{unread}</span>}
        </h2>
        {p.notifications.length === 0 ? (
          <p className="mt-2 text-mist">아직 알림이 없어요. 게시물이나 스토리를 올려 보세요.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line/60">
            {p.notifications.slice(0, 20).map((n) => (
              <li key={n.id} className="flex items-center gap-3 py-2.5">
                {n.charId && people[n.charId] ? (
                  <Avatar name={people[n.charId].name} id={n.charId} imageUrl={people[n.charId].imageUrl} size={36} />
                ) : (
                  <span className={`size-2 shrink-0 rounded-full ${n.read ? "bg-line" : "bg-lamp"}`} aria-hidden />
                )}
                <p className={`flex-1 text-sm ${n.kind === "caught" ? "text-lamp" : n.read ? "text-mist" : ""}`}>{n.text}</p>
                <span className="shrink-0 text-xs text-mist">{timeAgo(n.at)}</span>
                {n.kind === "dm" && n.charId && (
                  <Link href={`/dm/${n.charId}`} className="shrink-0 text-sm text-lamp">
                    보기
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 올리기 */}
      <section aria-labelledby="up-h">
        <h2 id="up-h" className="text-lg font-semibold">새로 올리기</h2>
        <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="올릴 곳">
          {(
            [
              ["post", "피드 게시물"],
              ["story", "스토리 (24시간)"],
            ] as const
          ).map(([v, label]) => (
            <label key={v} className={`cursor-pointer rounded-xl border px-4 py-2.5 text-center text-sm ${kind === v ? "border-lamp" : "border-line text-mist"}`}>
              <input type="radio" name="kind" className="sr-only" checked={kind === v} onChange={() => setKind(v)} />
              {label}
            </label>
          ))}
        </div>
        <label htmlFor="caption" className="sr-only">
          문구
        </label>
        <input
          id="caption"
          value={caption}
          maxLength={300}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="문구 쓰기 (선택)"
          className="mt-3 w-full rounded-xl border border-line bg-ink-raised px-4 py-3 placeholder:text-mist/60 focus:border-lamp focus:outline-none"
        />
        <input ref={postRef} type="file" accept="image/*" className="sr-only" onChange={onPost} />
        <button type="button" onClick={() => postRef.current?.click()} disabled={busy !== null} className="mt-3 h-12 w-full rounded-xl bg-lamp font-semibold text-ink disabled:opacity-50">
          {busy === "post" ? "올리는 중…" : "사진 골라서 올리기"}
        </button>
        {polling > 0 && <p className="mt-2 text-sm text-mist" role="status">반응이 들어오는 중이에요…</p>}
      </section>

      {stories.length > 0 && (
        <section aria-labelledby="mystory-h">
          <h2 id="mystory-h" className="text-lg font-semibold">내 스토리</h2>
          <ul className="mt-3 flex gap-3 overflow-x-auto pb-2">
            {stories.map((s) => (
              <li key={s.id} className="w-28 shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.imageUrl} alt={s.caption || "내 스토리"} className="aspect-[9/16] w-full rounded-xl object-cover" />
                <p className="mt-1 text-xs text-mist">
                  조회 {s.views} · 좋아요 {s.likedBy.length}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="myfeed-h">
        <h2 id="myfeed-h" className="text-lg font-semibold">내 피드</h2>
        {p.posts.length === 0 ? (
          <p className="mt-2 text-mist">아직 게시물이 없어요.</p>
        ) : (
          <ul className="mt-3 grid grid-cols-3 gap-1">
            {p.posts.map((post) => (
              <li key={post.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={post.imageUrl} alt={post.caption || "내 게시물"} className="aspect-square w-full object-cover" />
                <p className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/90 px-2 pt-6 pb-1.5 text-xs">
                  좋아요 {post.likes.toLocaleString("ko-KR")}
                  {post.likedBy.length > 0 && ` · ${post.likedBy.map((id) => people[id]?.name).filter(Boolean).slice(0, 2).join(", ")}`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
