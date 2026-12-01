import { todayKST } from "./events";
import "server-only";
import { randomUUID } from "node:crypto";
import { ThinkingLevel } from "@google/genai";
import { genderOf, idealOf, statsOf, type Character } from "./characters";
import { computeCompat, overall, playerStats, START_MONEY, statsNear, type Compat, type Gender, type Stats } from "./compat";
import { generateHeroineSetup } from "./encounter";
import { startIdentityJob } from "./identity";
import { normalizeLook } from "./lookGen";
import { basicsOf, saveLook } from "./lookStore";
import type { Look } from "./lookTypes";
import { generateDraftProfile } from "./photoPipeline";
import { getGemini, getModel } from "./gemini";
import { clampAffinity, describeProfile, loadPlayer, updatePlayer, type Notice, type Pending, type PlayerState } from "./player";
import { loadImage } from "./avatar";
import { classifyPostPhoto } from "./face";
import { commentOnMyPost } from "./postCommentsAi";
import { createCharacter, listCharactersBy, listPublicCharacters } from "./store";

/* ───────── 내 수준 · 궁합 ───────── */

export function myStats(s: PlayerState): Stats {
  // 재력은 현금 + 투자 평가액
  // 재력 = 현금 + 투자 평가액 + 가진 물건(집은 그대로, 차는 60%, 나머지는 30% 가치)
  const ownedValue = (s.owned ?? []).reduce((a, o) => a + o.price * (o.goods === "house" ? 1 : o.goods === "car" ? 0.6 : 0.3), 0);
  const assets = s.money == null ? null : s.money + s.investments.reduce((a, i) => a + i.value, 0) + Math.round(ownedValue);
  return playerStats(s.profile, s.face, { money: assets, jobTier: s.job?.tier ?? null });
}

export function compatFor(c: Character, s: PlayerState): Compat {
  return computeCompat({
    ideal: idealOf(c),
    theirStats: statsOf(c),
    playerGender: s.profile?.gender,
    playerStats: myStats(s),
    face: s.face,
    reputation: s.reputation,
  });
}

/** 팔로우하면 바로 맞팔해 주는지: 한 번이라도 만났거나, 외모가 아주 좋거나, 이상형에 맞으면 */
export function followsBack(c: Character, s: PlayerState): boolean {
  const f = s.follows[c.id];
  // 이벤트에서 맞팔을 거절한 사람: 궁합이 그때 기준(45)을 넘기 전에는 수동 팔로우로도 바로 맞팔하지 않는다
  if (f?.refused && compatFor(c, s).score < 45) return false;
  if (f && f.status !== "requested") return true;
  if (f?.status === "requested" && f.met !== false) return true;
  const compat = compatFor(c, s);
  const looks = myStats(s).looks;
  if (looks >= 85 || (compat.romance && looks >= 75)) return true;
  return compat.score >= 75 || (compat.romance && compat.faceMatch >= 75);
}

/** 모르는 사람(맞팔 아님)의 DM에 답할 확률을 깎는 정도 0~1: 성격이 개방적일수록 낮다 */
export function strangerReserve(c: Character): number {
  const t = `${c.personality} ${c.tagline}`;
  let r = 0.45;
  if (/밝|수다|여유|장난|털털|에너지|활발|외향|친화|직설/.test(t)) r -= 0.2;
  if (/차분|말수|경계|선을|낯|조용|신중|무심/.test(t)) r += 0.2;
  return Math.max(0.1, Math.min(0.8, r));
}

/** 플레이어가 이 캐릭터의 성별에 관심이 있는지 */
export function playerInterested(s: PlayerState, c: Character) {
  const want = s.profile?.interestedIn;
  if (!want || want === "모두") return true;
  return want === genderOf(c);
}

export function notify(s: PlayerState, n: Omit<Notice, "id" | "at" | "read">) {
  s.notifications.unshift({ ...n, id: randomUUID().slice(0, 8), at: Date.now(), read: false });
  s.notifications = s.notifications.slice(0, 80);
}

export function pushInbox(s: PlayerState, charId: string, text: string) {
  (s.inbox[charId] ??= []).push({ text, at: Date.now() });
}

/** 돈이 아직 없으면 프로필의 재력 단계로 시작 자금을 정한다 */
export function ensureMoney(s: PlayerState) {
  if (s.money == null && s.profile) s.money = START_MONEY[s.profile.wealth ?? "보통"] ?? 1500;
}

export async function allCharactersFor(playerId: string): Promise<Character[]> {
  const [pub, mine] = await Promise.all([listPublicCharacters(), listCharactersBy(playerId)]);
  const seen = new Set<string>();
  return [...mine, ...pub].filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
}

/* ───────── 하루 정산: 월급, 투자, 바람 들킬 확률 ───────── */

export async function settleDay(playerId: string, today: string) {
  const chars = await allCharactersFor(playerId);
  const byId = new Map(chars.map((c) => [c.id, c]));
  await updatePlayer(playerId, (s) => {
    if (!s.profile || s.settledOn === today) return;
    const first = !s.settledOn;
    s.settledOn = today;
    ensureMoney(s);
    if (first) return;
    // 월급은 하루치씩
    if (s.job) {
      const pay = Math.round(s.job.salary / 30);
      s.money = (s.money ?? 0) + pay;
    }
    // 투자: 위험도만큼 출렁인다
    for (const inv of s.investments) {
      const drift = 0.002 * inv.risk;
      const vol = 0.012 * inv.risk;
      const r = drift + (Math.random() * 2 - 1) * vol * 1.7;
      inv.value = Math.max(0, Math.round(inv.value * (1 + r)));
    }
    // 약속한 날이 지났는데 안 나갔으면 서운해한다
    for (const d of s.dates ?? []) {
      if (d.status === "accepted" && d.date < today) {
        d.status = "missed";
        s.affinity[d.charId] = clampAffinity((s.affinity[d.charId] ?? 0) - 8);
        const c = byId.get(d.charId);
        if (c) {
          pushInbox(s, d.charId, ["어제 약속 까먹었어?", "연락도 없이 안 나오는 건 좀 아니지 않아?", "어제 기다렸는데..."][Math.floor(Math.random() * 3)]);
          notify(s, { kind: "dm", text: `${c.name}님이 메시지를 보냈어요.`, charId: d.charId });
        }
      }
    }
    // 평판은 천천히 회복
    if (s.reputation < 70) s.reputation = Math.min(70, s.reputation + 1);
    checkCheating(s, byId);
  });
}

/** 연인이 있는데 다른 사람과 플러팅을 이어 가면 들킬 수 있다 */
function checkCheating(s: PlayerState, byId: Map<string, Character>) {
  if (!s.partners.length) return;
  const flirtCount = Object.entries(s.flirts)
    .filter(([id]) => !s.partners.includes(id) || s.partners.length > 1)
    .reduce((a, [, n]) => a + n, 0);
  const extraPartners = s.partners.length - 1;
  const risk = Math.min(0.85, flirtCount * 0.08 + extraPartners * 0.3);
  if (risk <= 0 || Math.random() >= risk) return;
  const victim = s.partners[Math.floor(Math.random() * s.partners.length)];
  const c = byId.get(victim);
  const name = c?.name ?? "연인";
  const rivals = s.partners.filter((p) => p !== victim).concat(Object.keys(s.flirts).filter((id) => id !== victim && s.flirts[id] > 0));
  const rivalName = byId.get(rivals[0])?.name;
  breakUp(s, victim, `${name}님이 바람을 알아챘어요${rivalName ? ` (${rivalName}님과의 DM)` : ""}. 헤어졌고 소문이 퍼졌어요.`, `사용자가 바람을 피운 걸 알고(${rivalName ? `${rivalName}와(과) 연락한 DM을 봄` : "다른 사람과 연락한 걸 알게 됨"}) 당신이 헤어지자고 했다`);
  pushInbox(s, victim, rivalName ? `${rivalName}이랑 연락하는 거 다 봤어.\n\n우리 그만하자. 연락하지 마.` : "다 알았어.\n\n우리 그만하자. 연락하지 마.");
  s.reputation = Math.max(0, s.reputation - 25);
  s.crowdFollowers = Math.round(s.crowdFollowers * 0.7);
  // 소문: 다른 연애 상대들의 호감도도 떨어진다
  for (const [id, f] of Object.entries(s.follows)) {
    if (id === victim || f.status !== "mutual") continue;
    s.affinity[id] = clampAffinity((s.affinity[id] ?? 20) - 12);
  }
  for (const p of s.partners) {
    s.affinity[p] = clampAffinity((s.affinity[p] ?? 50) - 20);
  }
  notify(s, { kind: "info", text: `평판이 ${s.reputation}점으로 떨어졌어요. 당분간 새로운 사람들이 거리를 둬요.` });
  s.flirts = {};
}

export function breakUp(s: PlayerState, id: string, text: string, reason = "당신이 헤어지자고 했다") {
  (s.breakups ??= {})[id] = { at: Date.now(), by: "character", reason };
  s.partners = s.partners.filter((p) => p !== id);
  s.affinity[id] = 0;
  s.follows[id] = { status: "met", since: Date.now() };
  notify(s, { kind: "caught", text, charId: id });
}

/* ───────── 인기도: 게시물·스토리·프로필 사진에 대한 반응 ───────── */

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

async function opener(c: Character, s: PlayerState, situation: string): Promise<string> {
  try {
    const res = await getGemini().models.generateContent({
      model: getModel(),
      contents: `너는 ${c.name}(${c.age ?? ""}세, ${c.job ?? ""}). 성격: ${c.personality}\n말투: ${c.speechStyle}\n상황: ${situation}. 상대 정보: ${describeProfile(s.profile).replace(/\n/g, ", ")}\n${snsFacts(s)}\n실제 DM처럼 짧게 1~2문장만 써. 지문·따옴표 없이 메시지만.`,
      // 생각(thinking)도 출력 토큰을 쓰므로 한도를 넉넉히 두고 생각은 최소로 (작게 두면 메시지가 중간에 잘린다)
      config: { temperature: 1, maxOutputTokens: 1024, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
    });
    if (res.candidates?.[0]?.finishReason === "MAX_TOKENS") throw new Error("잘린 메시지");
    const t = res.text?.trim().replace(/^(draft\s*\d*\s*:|초안\s*\d*\s*:)\s*/i, "");
    if (t) return t.slice(0, 300);
  } catch {}
  return pick(["사진 보고 왔어요 ㅎㅎ 분위기 좋으시네요", "갑자기 DM 죄송해요.. 프사 보고 궁금해서요", "혹시 이 근처 사세요? 반가워서요"]);
}

export type WaveKind = "post" | "story" | "avatar";

const SHOWS_KO = { full: "전신이 나온 사진", half: "상반신 사진", face: "얼굴 셀카", none: "사람이 안 나온 사진(음식·풍경 등)" } as const;

/**
 * 상대가 플레이어 SNS에서 실제로 볼 수 있는 것.
 * DM·대화에서 없는 게시물(피드 글·영상·전신 사진)을 봤다고 지어내지 않도록 프롬프트에 넣는다.
 */
export function snsFacts(s: Pick<PlayerState, "avatarUrl" | "posts" | "stories" | "isPublic">, opts: { follower?: boolean } = {}): string {
  const canSee = s.isPublic || opts.follower;
  const stories = s.stories.filter((x) => Date.now() - x.at < 86_400_000);
  const lines = [
    `- 프로필 사진: ${s.avatarUrl ? "있음" : "없음 (기본 이미지)"}`,
    !canSee
      ? "- 비공개 계정이라 게시물·스토리는 볼 수 없음"
      : s.posts.length === 0
        ? "- 피드 게시물: 0개 (아무것도 안 올림)"
        : `- 피드 게시물 ${s.posts.length}개: ${s.posts
            .slice(0, 6)
            .map((p) => `${p.shows ? SHOWS_KO[p.shows] : "사진"}${p.caption ? ` "${p.caption.slice(0, 40)}"` : ""}`)
            .join(", ")}`,
    canSee && stories.length ? `- 오늘 스토리 ${stories.length}개: ${stories.map((x) => (x.caption ? `"${x.caption.slice(0, 30)}"` : "사진")).join(", ")}` : "",
  ].filter(Boolean);
  return `[상대 SNS에 실제로 있는 것 — 이것 말고는 본 적 없음]
${lines.join("\n")}
여기 없는 게시물·글·영상·사진을 봤다고 말하지 마세요. 게시물이 0개면 피드나 게시글 이야기를 하지 말고, 프로필 사진(또는 실제로 본 것)을 보고 온 것으로 말하세요.`;
}

/** 예전에 올려서 아직 분류가 안 된 게시물을 분류해 둔다 (한 번에 최대 6장) */
async function classifyOldPosts(playerId: string, s: PlayerState) {
  const todo = s.posts.filter((p) => !p.shows).slice(0, 6);
  if (!todo.length) return;
  const done = await Promise.all(
    todo.map(async (p) => {
      const img = await loadImage(p.imageUrl);
      return [p.id, img ? await classifyPostPhoto(img) : "none"] as const;
    }),
  );
  await updatePlayer(playerId, (st) => {
    for (const [id, shows] of done) {
      const p = st.posts.find((x) => x.id === id);
      if (p && shows) p.shows = shows;
    }
  });
}

/**
 * 반응 시뮬레이션. 외모 점수·이상형 궁합·공개 여부로 좋아요, 팔로우, 선디엠이 결정된다.
 * 응답을 기다리지 않도록 백그라운드에서 돈다.
 */
export async function runWave(playerId: string, kind: WaveKind, itemId?: string) {
  let s0 = await loadPlayer(playerId);
  if (!s0.profile) return;
  if (s0.posts.some((p) => !p.shows)) {
    await classifyOldPosts(playerId, s0);
    s0 = await loadPlayer(playerId);
  }
  // 이번에 반응하는 대상 (DM 문구가 실제로 본 것만 말하도록)
  const src = kind === "post" ? s0.posts.find((p) => p.id === itemId) : kind === "story" ? s0.stories.find((p) => p.id === itemId) : undefined;
  const chars = (await allCharactersFor(playerId)).filter((c) => c.id !== itemId);
  const stats = myStats(s0);
  const looks = stats.looks;
  const pub = s0.isPublic;
  const repFactor = Math.max(0.3, s0.reputation / 70);

  type Act = { c: Character; like: boolean; follow: boolean; dm: boolean; reply: boolean };
  const acts: Act[] = [];
  for (const c of chars) {
    const f = s0.follows[c.id]?.status;
    if (s0.partners.includes(c.id) && kind !== "avatar") {
      acts.push({ c, like: Math.random() < 0.9, follow: false, dm: false, reply: kind === "story" && Math.random() < 0.5 });
      continue;
    }
    const cp = compatFor(c, s0);
    const aff = s0.affinity[c.id] ?? 0;
    if (f === "mutual") {
      const like = Math.random() < 0.3 + aff / 150;
      const reply = kind === "story" && aff >= 40 && Math.random() < 0.15 + aff / 300;
      acts.push({ c, like, follow: false, dm: false, reply });
      continue;
    }
    if (!pub) continue; // 비공개 계정은 맞팔 밖으로 퍼지지 않는다
    const allure = cp.romance ? (cp.faceMatch / 100) * (looks / 100) * repFactor : 0.1;
    const like = Math.random() < allure * 0.9;
    const canFollow = f !== "follower" && f !== "request_in";
    const follow = canFollow && cp.romance && looks >= 70 && cp.score >= 55 && Math.random() < ((looks - 60) / 50) * repFactor;
    const dm = canFollow && cp.romance && looks >= 80 && cp.score >= 62 && Math.random() < ((looks - 70) / 40) * repFactor;
    if (like || follow || dm) acts.push({ c, like, follow: follow || dm, dm, reply: false });
  }

  // 선디엠·스토리 답장 문구는 미리 만든다
  const texts = new Map<string, string>();
  const about = kind === "story" ? "스토리" : kind === "avatar" ? "프로필 사진" : "새 게시물";
  await Promise.all(
    acts.filter((a) => a.dm || a.reply).slice(0, 4).map(async (a) => texts.set(a.c.id, await opener(a.c, s0, a.reply ? `${s0.profile?.nickname ?? "상대"}의 스토리를 보고 답장을 보낸다` : `SNS에서 ${s0.profile?.nickname ?? "처음 보는 사람"}의 ${about}${src?.caption ? `("${src.caption.slice(0, 60)}")` : ""}${src?.shows ? ` — ${SHOWS_KO[src.shows]}` : ""}을(를) 보고 먼저 DM을 보낸다. 방금 본 그것 이야기를 하고, 보지 않은 사진·글 이야기는 지어내지 마`))),
  );

  // 일반 사람들(군중) 반응: 외모가 높을수록 지수적으로 커진다
  const crowdBase = pub ? Math.pow(looks / 100, 3) * 450 * repFactor : 0;
  const crowdLikes = Math.round((pub ? 3 + crowdBase : 1 + s0.crowdFollowers * 0.05) * (0.7 + Math.random() * 0.6));
  const crowdFollow = pub ? Math.round(Math.pow(looks / 100, 4) * 90 * repFactor * Math.random()) : 0;

  // 반응은 한꺼번에 오지 않는다: 몇 분~며칠에 걸쳐 조금씩 들어오게 예약한다
  const now = Date.now();
  const MIN = 60_000;
  const rand = (lo: number, hi: number) => now + Math.round((lo + Math.random() * (hi - lo)) * MIN);
  const item = { kind, id: itemId };
  const plan: Pending[] = [];
  // 군중 좋아요: 처음 1시간에 절반쯤, 나머지는 하루에 걸쳐
  if (crowdLikes > 0 && kind !== "avatar") {
    const chunks = Math.min(12, Math.max(2, Math.round(crowdLikes / 4)));
    let left = crowdLikes;
    for (let i = 0; i < chunks && left > 0; i++) {
      const n = i === chunks - 1 ? left : Math.max(1, Math.round((left / (chunks - i)) * (0.6 + Math.random() * 0.8)));
      left -= n;
      const t = Math.pow((i + Math.random()) / chunks, 2.2); // 앞쪽에 몰리되 점점 뜸해진다
      plan.push({ at: now + Math.round((3 + t * 1440) * MIN), kind: "crowdLikes", item, n });
    }
  }
  // 군중 팔로우: 하루 이틀에 걸쳐 1~3명씩
  let leftF = crowdFollow;
  while (leftF > 0) {
    const n = Math.min(leftF, 1 + Math.floor(Math.random() * 3));
    leftF -= n;
    plan.push({ at: rand(20, 2880), kind: "crowdFollow", n });
  }
  for (const a of acts) {
    if (a.like) plan.push({ at: rand(5, 240), kind: "like", charId: a.c.id, item });
    if (a.dm) plan.push({ at: rand(90, 720), kind: "dm", charId: a.c.id, item, text: texts.get(a.c.id) });
    else if (a.follow) plan.push({ at: rand(30, 1440), kind: "follow", charId: a.c.id });
    if (a.reply && texts.has(a.c.id)) plan.push({ at: rand(10, 180), kind: "reply", charId: a.c.id, text: texts.get(a.c.id) });
  }
  // 맞팔인 사람들이 내 게시물 사진을 보고 댓글을 단다 (좋아요 누른 사람 중 일부, 최대 3명, 몇 분~몇 시간 뒤)
  if (kind === "post" && src) {
    const commenters = acts
      .filter((a) => a.like && (s0.follows[a.c.id]?.status === "mutual" || s0.partners.includes(a.c.id)))
      .filter((a) => Math.random() < (s0.partners.includes(a.c.id) ? 0.8 : 0.35 + (s0.affinity[a.c.id] ?? 0) / 250))
      .slice(0, 3);
    const nick = s0.profile?.nickname ?? "상대";
    const made = await Promise.all(commenters.map(async (a) => ({ a, text: await commentOnMyPost(a.c, src.imageUrl, src.caption, nick) })));
    for (const { a, text } of made) if (text) plan.push({ at: rand(10, 300), kind: "comment", charId: a.c.id, key: `me/${itemId}`, text });
  }
  // 외모가 아주 높으면 모르는 사람(새 인물)이 먼저 연락해 온다 (몇 시간 뒤)
  if (pub && looks >= 78 && Math.random() < ((looks - 70) / 40) * repFactor) plan.push({ at: rand(120, 1440), kind: "admirer" });
  await updatePlayer(playerId, (s) => {
    (s.pending ??= []).push(...plan);
  });
}

/** 때가 된 예약 반응을 넣는다. upTo를 주면 그 시각까지 (하루 끝내기는 전부) */
export async function deliverPending(playerId: string, upTo = Date.now()) {
  const names = new Map((await allCharactersFor(playerId)).map((c) => [c.id, c]));
  let admirers = 0;
  await updatePlayer(playerId, (s) => {
    if (!s.pending?.length) return;
    const due = s.pending.filter((p) => p.at <= upTo).sort((a, b) => a.at - b.at);
    if (!due.length) return;
    s.pending = s.pending.filter((p) => p.at > upTo);
    let likes = 0;
    let follows = 0;
    for (const p of due) {
      const c = p.charId ? names.get(p.charId) : undefined;
      const post = p.item?.kind === "post" ? s.posts.find((x) => x.id === p.item?.id) : undefined;
      const story = p.item?.kind === "story" ? s.stories.find((x) => x.id === p.item?.id) : undefined;
      const about = p.item?.kind === "story" ? "스토리" : p.item?.kind === "avatar" ? "프로필 사진" : "게시물";
      const st = p.charId ? s.follows[p.charId]?.status : undefined;
      if (p.kind === "crowdLikes" && p.n) {
        if (post) post.likes += p.n;
        if (story) story.views += p.n * 3 + 2;
        likes += p.n;
      } else if (p.kind === "crowdFollow" && p.n) {
        s.crowdFollowers += p.n;
        follows += p.n;
      } else if (p.kind === "like" && c) {
        if (post && !post.likedBy.includes(c.id)) {
          post.likedBy.push(c.id);
          post.likes++;
        }
        if (story && !story.likedBy.includes(c.id)) story.likedBy.push(c.id);
        notify(s, { kind: "like", text: `${c.name}님이 ${about}에 좋아요를 눌렀어요.`, charId: c.id });
      } else if (p.kind === "follow" && c && st !== "mutual") {
        s.follows[c.id] = { status: st === "requested" ? "mutual" : "follower", since: p.at };
        notify(s, { kind: "follow", text: st === "requested" ? `${c.name}님이 맞팔했어요.` : `${c.name}님이 나를 팔로우해요.`, charId: c.id });
      } else if (p.kind === "dm" && c && st !== "mutual") {
        s.follows[c.id] = { status: "request_in", since: p.at };
        s.affinity[c.id] = Math.max(s.affinity[c.id] ?? 0, 30);
        pushInbox(s, c.id, p.text ?? "사진 보고 연락드려요 ㅎㅎ");
        notify(s, { kind: "dm", text: `${c.name}님이 메시지를 보냈어요.`, charId: c.id });
      } else if ((p.kind === "reply" || p.kind === "hello") && c && p.text) {
        // 스토리 답장은 어느 스토리에 단 건지 사진을 같이 넣는다
        if (p.kind === "reply" && story) (s.inbox[c.id] ??= []).push({ text: p.text, at: Date.now(), storyImage: story.imageUrl });
        else pushInbox(s, c.id, p.text);
        notify(s, { kind: "dm", text: p.kind === "reply" ? `${c.name}님이 스토리에 답장했어요.` : `${c.name}님이 메시지를 보냈어요.`, charId: c.id });
      } else if ((p.kind === "comment" || p.kind === "commentReply") && c && p.key && p.text) {
        // 맞팔인 사람의 댓글(내 게시물) 또는 내 댓글에 대한 답글
        if (s.follows[c.id]?.status !== "mutual" && !s.partners.includes(c.id)) continue;
        (s.comments[p.key] ??= []).push({ id: randomUUID().slice(0, 8), by: c.id, text: p.text, at: p.at });
        notify(s, { kind: "comment", text: p.kind === "comment" ? `${c.name}님이 내 게시물에 댓글을 남겼어요: ${p.text.slice(0, 30)}` : `${c.name}님이 답글을 남겼어요: ${p.text.slice(0, 30)}`, charId: c.id });
      } else if (p.kind === "admirer") {
        admirers++;
      }
    }
    if (likes > 0) notify(s, { kind: "like", text: `좋아요 ${likes.toLocaleString("ko-KR")}개` });
    if (follows > 0) notify(s, { kind: "follow", text: `새 팔로워 ${follows}명` });
  });
  for (let i = 0; i < Math.min(admirers, 1); i++) {
    const s = await loadPlayer(playerId);
    await spawnAdmirer(playerId, myStats(s)).catch((e) => console.error("선디엠 인물 생성 실패", e));
  }
}

/** 맞팔이 된 뒤, 상대가 마음이 있으면 한참 있다가 먼저 DM을 보낸다 */
export async function scheduleHello(playerId: string, c: Character) {
  const s = await loadPlayer(playerId);
  const cp = compatFor(c, s);
  const aff = s.affinity[c.id] ?? 0;
  const chance = Math.min(0.8, (cp.romance ? 0.25 : 0.1) + cp.score / 250 + aff / 200);
  if (Math.random() > chance) return;
  const text = await opener(c, s, `SNS에서 서로 팔로우하게 된 ${s.profile?.nickname ?? "상대"}에게 처음으로 가볍게 DM을 보낸다`);
  const at = Date.now() + Math.round((40 + Math.random() * 400) * 60_000);
  await updatePlayer(playerId, (st) => {
    (st.pending ??= []).push({ at, kind: "hello", charId: c.id, text });
  });
}

/** 데이트가 끝나고 한두 시간 뒤 상대가 먼저 연락한다 */
/** 오늘 이 사람과 데이트했으면 그 분위기 (대화·데이트 후 DM에 같이 들어간다) */
export function dateMoodText(s: PlayerState, charId: string, isAdultChar: boolean): string {
  const today = todayKST();
  const d = (s.dates ?? []).filter((x) => x.charId === charId && x.status === "done" && x.date === today).at(-1);
  if (!d) return "";
  const motel = d.place === "모텔";
  const lines = [`[오늘 데이트] 오늘 사용자와 ${d.place} 데이트를 했다. 그 여운(설렘·아쉬움·장난)이 말투에 묻어난다.`];
  if (s.adultOk) {
    lines.push(
      motel
        ? "오늘 함께 밤을 보낸 사이다. 그 밤을 은근히 떠올리게 하는 진한 플러팅과 야릇한 말을 섞는다."
        : "은근히 야릇한 농담·플러팅을 가끔 섞는다.",
    );
    lines.push(isAdultChar ? "성인 사이의 합의된 표현이라 수위를 조금 올려도 되지만 짧은 DM답게." : "노골적인 묘사 없이 암시에서 멈춘다.");
  }
  return lines.join(" ");
}

/** 데이트 직후(몇 초 뒤) 상대가 먼저 보내는 DM. 데이트마다 한 번만 */
export async function sendAfterDateDm(playerId: string, c: Character, dateId: string) {
  const s = await loadPlayer(playerId);
  const d = s.dates?.find((x) => x.id === dateId);
  if (!d || d.afterDm) return;
  const mood = dateMoodText(s, c.id, c.isAdult);
  const text = await opener(c, s, `방금 ${s.profile?.nickname ?? "상대"}와 ${d.place} 데이트를 하고 헤어져서 먼저 DM을 보낸다. ${mood}`);
  await updatePlayer(playerId, (st) => {
    const x = st.dates?.find((y) => y.id === dateId);
    if (!x || x.afterDm) return;
    x.afterDm = true;
    pushInbox(st, c.id, text);
    notify(st, { kind: "dm", text: `${c.name}님이 메시지를 보냈어요.`, charId: c.id });
  });
}

export async function scheduleAfterDate(playerId: string, c: Character, place: string) {
  const s = await loadPlayer(playerId);
  const text = await opener(c, s, `${s.profile?.nickname ?? "상대"}와 ${place} 데이트를 하고 한두 시간 지나 다시 생각나서 DM을 보낸다. ${dateMoodText(s, c.id, c.isAdult)}`);
  const at = Date.now() + Math.round((30 + Math.random() * 120) * 60_000);
  await updatePlayer(playerId, (st) => {
    (st.pending ??= []).push({ at, kind: "hello", charId: c.id, text });
  });
}

function admirerGender(s: PlayerState): Gender {
  const want = s.profile?.interestedIn;
  if (want === "남성" || want === "여성") return want;
  return s.profile?.gender === "여성" ? "남성" : "여성";
}

/** SNS를 보고 먼저 DM을 보낸 새 인물. 수준은 플레이어 근처 */
export async function spawnAdmirer(playerId: string, base: Stats) {
  const s = await loadPlayer(playerId);
  const gender = admirerGender(s);
  // 외모 수치(appearance)는 쓰지 않는다: 이 인물의 외모는 플레이어 수준(stats.looks)에 맞춰 이미지 파이프라인이 정한다
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { appearance: _appearance, ...setup } = await generateHeroineSetup(
    { concept: `SNS에서 플레이어를 보고 반해서 먼저 DM을 보낸 사람. 첫 인사(greeting)는 먼저 보내는 DM 한두 문장으로, 아래에 실제로 있는 것만 보고 왔다고 말한다.\n${snsFacts(s)}`, gender },
    describeProfile(s.profile),
  );
  const seed = randomUUID();
  const stats = statsNear(base, seed, 10);
  const style = "realistic" as const;
  let imageUrl: string | null = null;
  let look: Look | null = null;
  try {
    // 새 이미지 파이프라인: 외형 → 기준 정면 → 프로필 사진
    const r = await generateDraftProfile({ ...setup, gender, imageStyle: style, looks: stats.looks, wealth: stats.wealth }, null, seed);
    imageUrl = r.url;
    look = r.look;
  } catch (err) {
    console.error("선디엠 인물 프로필 생성 실패", err instanceof Error ? err.message : err);
  }
  const c = await createCharacter(
    { ...setup, gender, visibility: "private", isAdult: false, imageUrl, imageStyle: style },
    playerId,
    { stats, origin: "crowd" },
  );
  if (look) await saveLook(c, normalizeLook(look, basicsOf(c)).look);
  startIdentityJob(c);
  await updatePlayer(playerId, (st) => {
    st.follows[c.id] = { status: "request_in", since: Date.now() };
    st.affinity[c.id] = 35;
    st.memories[c.id] = "SNS에서 사용자의 사진을 보고 먼저 DM을 보냈다.";
    pushInbox(st, c.id, c.greeting);
    notify(st, { kind: "dm", text: `처음 보는 ${c.name}님이 DM을 보냈어요.`, charId: c.id });
  });
}

/* ───────── 답이 없으면 다시 연락 ───────── */

const pinging = new Set<string>();

/** 맞팔 상대가 내 답을 오래 못 받으면 호감도에 따라 먼저 DM을 보낸다 */
export async function checkUnread(playerId: string) {
  if (pinging.has(playerId)) return;
  pinging.add(playerId);
  try {
    const s = await loadPlayer(playerId);
    const now = Date.now();
    const chars = await allCharactersFor(playerId);
    const due = chars.filter((c) => {
      const aff = s.affinity[c.id] ?? 0;
      const last = s.lastChat[c.id];
      if (s.follows[c.id]?.status !== "mutual" || !last || aff < 40) return false;
      if ((s.lastPing[c.id] ?? 0) > last) return false; // 이미 한 번 연락함
      if (s.inbox[c.id]?.length) return false;
      const wait = s.partners.includes(c.id) ? 60 * 60e3 : aff >= 70 ? 2 * 60 * 60e3 : 6 * 60 * 60e3;
      return now - last > wait;
    });
    for (const c of due.slice(0, 3)) {
      const aff = s.affinity[c.id] ?? 0;
      const text = await opener(
        c,
        s,
        `마지막 대화 뒤로 몇 시간째 답이 없음. 호감도 ${aff}/100${s.partners.includes(c.id) ? ", 연인 사이" : ""}. 서운함·궁금함·장난 중 성격에 맞게 먼저 연락하는 상황. 사진·스토리가 아니라 대화 공백`,
      );
      await updatePlayer(playerId, (st) => {
        st.lastPing[c.id] = Date.now();
        pushInbox(st, c.id, text);
        notify(st, { kind: "dm", text: `${c.name}님이 DM을 보냈어요.`, charId: c.id });
      });
    }
  } finally {
    pinging.delete(playerId);
  }
}

/* ───────── 생일: 친한 사람들이 먼저 축하 DM을 보낸다 ───────── */

/** 한국 시간으로 오늘이 플레이어 생일인지 */
export function isBirthday(s: PlayerState, now = new Date()) {
  const p = s.profile;
  if (!p?.birthMonth || !p.birthDay) return false;
  const kst = new Date(now.getTime() + 9 * 3600_000);
  return kst.getUTCMonth() + 1 === p.birthMonth && kst.getUTCDate() === p.birthDay;
}

const celebrating = new Set<string>();
export async function birthdayWishes(playerId: string) {
  if (celebrating.has(playerId)) return;
  celebrating.add(playerId);
  try {
    const s0 = await loadPlayer(playerId);
    const year = new Date(Date.now() + 9 * 3600_000).getUTCFullYear();
    if (!isBirthday(s0) || s0.birthdayYear === year) return;
    const chars = await allCharactersFor(playerId);
    const close = chars
      .filter((c) => s0.follows[c.id]?.status === "mutual" && ((s0.affinity[c.id] ?? 0) >= 35 || s0.partners.includes(c.id)))
      .sort((a, b) => Number(s0.partners.includes(b.id)) - Number(s0.partners.includes(a.id)) || (s0.affinity[b.id] ?? 0) - (s0.affinity[a.id] ?? 0))
      .slice(0, 3);
    const texts = await Promise.all(close.map((c) => opener(c, s0, `오늘이 ${s0.profile?.nickname ?? "상대"}의 생일이라 먼저 축하 DM을 보낸다${s0.partners.includes(c.id) ? " (연인 사이)" : ""}`)));
    await updatePlayer(playerId, (s) => {
      if (s.birthdayYear === year) return;
      s.birthdayYear = year;
      close.forEach((c, i) => {
        if (!texts[i]) return;
        pushInbox(s, c.id, texts[i]);
        notify(s, { kind: "dm", text: `${c.name}님이 생일 축하 DM을 보냈어요.`, charId: c.id });
      });
      notify(s, { kind: "info", text: "생일 축하해요! 오늘은 친한 사람들이 먼저 연락해 올 거예요." });
    });
  } finally {
    celebrating.delete(playerId);
  }
}

export { overall };
