import "server-only";
import { devotionBlock, isDevotedTo } from "./devotion";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { HarmBlockThreshold, HarmCategory, ThinkingLevel, type Content, type GenerateContentConfig } from "@google/genai";
import { genderOf, idealOf, type Character } from "./characters";
import { attitudeFor, FACE_TYPES, IDEAL_RULE, idealPrompt } from "./compat";
import { getGemini, getModel } from "./gemini";
import { situationText } from "./outfit";
import { clampAffinity, describeProfile, loadPlayer, updatePlayer, type DmTurn, type PlayerState } from "./player";
import { buildSystemInstruction, splitMeta, toneRule } from "./prompt";
import { dmStyleBlock } from "./dmStyle";
import { todayKST } from "./events";
import { DM_PHOTO_KINDS, type DmPhotoKind } from "./lookTypes";
import { takePhoto } from "./photoPipeline";
import { addStory } from "./social";
import { planReply, replyGap, unanswered } from "./replyTiming";
import { compatFor, dateMoodText, followsBack, isBirthday, notify, snsFacts, strangerReserve } from "./sim";
import { readDmLog } from "./dmLog";
import { maybeUpdateMemory, memoryText } from "./dmMemory";
import { applySpeechHabits, speechBlock, speechProfileOf } from "./speechProfile";
import { findCharacter } from "./store";

// DM 답장 만들기. 화면이 열려 있을 때(스트리밍)와 서버가 대신 보낼 때(답장 시각이 되면) 같이 쓴다.

const MAX_HISTORY = 40;

export type Nudge = "idle" | "typing" | "reach";
const TONE_CHECK = "[답장 전 확인 — 메시지 아님] 이 사람의 타이핑 습관대로(다른 캐릭터와 같은 말투 금지). 말풍선 1~3개, 짧게. 평범한 말에 ㅋㅋ를 붙이지 않는다. 매번 질문으로 끝내지 않는다. 상담원·AI 말투, 상대 말 되풀이·요약 금지. 대화 기록에 없는 일(했던 말·약속·보낸 사진)을 지어내지 않는다. 상대 맞춤법은 지적하지 않는다.";
/** 사진 장면: 캐릭터가 적은 장면 + 상대가 실제로 요청한 말(노출·옷 요청이 빠지지 않게) */
function photoScene(scene: string, history: DmTurn[] | undefined) {
  const asked = photoAsk(history);
  return asked ? `${scene} (상대가 요청한 내용을 반드시 반영: "${asked.slice(-240)}")` : scene;
}
/** 최근 사용자 말 가운데 사진을 요청한 말들 (마지막 말이 '응 보내줘'여도 그 앞의 실제 요청을 놓치지 않게). 사진 얘기가 없으면 빈 문자열 */
const PHOTO_ASK_RE = /사진|셀카|셀피|찍어|보내\s?줘|보내봐|보여\s?줘|보여봐|얼굴|입었|입엇|ootd|전신|거울|인증/i;
function photoAsk(history: DmTurn[] | undefined): string {
  const recent = (history ?? []).filter((m) => m.role === "user").slice(-4);
  const i = recent.findIndex((m) => PHOTO_ASK_RE.test(m.content));
  return i < 0 ? "" : recent.slice(i).map((m) => m.content).join(" / ");
}
const NUDGE: Record<Nudge, string> = {
  idle: "[상황 안내 — 사용자 메시지 아님] 사용자가 한동안 답이 없습니다. 당신이 먼저 짧게 말을 거세요. 지금 무엇을 하고 있는지(장소·시간대에 맞게, 예: PC방이면 게임 화면, 카페면 음료) 말하고, 호감도가 20 이상이면 그 모습을 daily 사진으로 보내도 좋습니다. 재촉하거나 서운해하는 건 호감도와 성격에 맞게. affinity는 0.",
  reach:
    "[상황 안내 — 사용자 메시지 아님] 한참 연락이 없었다. 당신이 먼저 DM을 보낸다. 매번 안부를 묻거나 관심을 표현할 필요는 없다. 지금 당신의 하루에서 자연스럽게 나온 한마디로 (이번엔 이런 결: __INTENT__). 위 대화 기록에 없는 일(같이 한 일·약속·보낸 사진·했던 말)을 있었던 것처럼 지어내지 않는다. 말풍선 1~2개, affinity는 0.",
  typing: "[상황 안내 — 사용자 메시지 아님] 사용자가 메시지를 한참 입력하다가 보내지 않고 지웠습니다(입력 중 표시가 떴다가 사라짐). 그걸 눈치챈 것처럼 가볍게 반응하세요. 예: '뭐야 쓰다 말았어?', '자?', '할 말 있음 해 ㅋㅋ'. 성격과 호감도에 맞게 한두 마디. affinity는 0.",
};

/** 먼저 보내는 DM의 결 (매번 '뭐해?'가 되지 않게) */
const REACH_INTENTS = [
  "그냥 부르기 ('야', '자?', '머해' 같은 한 단어)",
  "지금 하고 있는 일에서 생긴 짧은 푸념이나 자랑",
  "방금 본 웃긴 것이나 신기한 것 얘기 (무엇인지 구체적으로)",
  "밥·카페·퇴근 같은 일상 질문 하나",
  "고민 중인 것 물어보기 (뭐 살지, 뭐 먹을지 등)",
  "예전 대화 기록에 실제로 있던 얘기 이어 가기 (기록에 있을 때만, 없으면 다른 결로)",
  "시간 되냐고 툭 묻기",
];

// 성인 캐릭터는 성적 표현 필터를 끈다. 위험 행위(DANGEROUS_CONTENT)는 항상 기본 차단 유지.
// Google의 정책상 끌 수 없는 필터(아동 안전 등)는 이 설정과 관계없이 동작한다.
function safetyFor(isAdult: boolean) {
  return [
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: isAdult ? HarmBlockThreshold.OFF : HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: isAdult ? HarmBlockThreshold.OFF : HarmBlockThreshold.BLOCK_ONLY_HIGH },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
  ];
}

export type ReplyDone = {
  text: string;
  affinityDelta: number;
  affinity: number;
  photo: { kind: string; scene: string } | null;
  story: boolean;
  coupled: boolean;
};

export type Prepared =
  | { kind: "ignored"; affinity: number }
  | { kind: "ok"; character: Character; contents: Content[]; config: GenerateContentConfig; finish: (full: string) => Promise<ReplyDone> };

export type ReplyInput = {
  playerId: string;
  character: Character;
  messages: DmTurn[];
  story?: string;
  nudge?: Nudge;
  /** 답장 계획의 판(rev). 답장을 만드는 동안 새 메시지가 오면 계획을 지우지 않고 이어서 답하게 한다 */
  planRev?: number;
};

/** 계획을 끝낸다: 그사이 새로 보낸 메시지가 없으면 지우고, 있으면 '대화 중'으로 이어서 답할 시각을 잡는다 */
function closePlan(st: PlayerState, characterId: string, rev: number | undefined) {
  const p = st.replyPlans?.[characterId];
  if (!p) return;
  if (rev == null || (p.rev ?? 0) === rev) {
    delete st.replyPlans![characterId];
    return;
  }
  // 답장을 쓰는 동안 더 온 메시지: 대화방을 보고 있으니 바로 읽고, 그 개수만큼 읽고 쓴 뒤 답한다
  const now = Date.now();
  const extra = Math.max(1, (p.rev ?? 0) - rev);
  p.readAt = now + 1500;
  p.replyAt = p.readAt + replyGap(extra, p.history ?? []);
  p.at = now;
}

/** 답장을 만들 준비: 읽씹 여부를 정하고, 모델에 보낼 내용과 끝난 뒤 기록할 함수를 돌려준다 */
export async function prepareReply(input: ReplyInput): Promise<Prepared> {
  const { playerId, character, story, nudge } = input;
  const characterId = character.id;
  const player = await loadPlayer(playerId);
  const status = player.follows[characterId]?.status;
  const stranger = status !== "mutual" && status !== "request_in";
  const affinity = player.affinity[characterId] ?? (stranger ? 10 : 20);
  const compat = compatFor(character, player);
  const isPartner = player.partners.includes(characterId);
  // 만든 사람이 "이 사용자에게 순종·헌신"으로 설정한 캐릭터: 설정이 공통 현실성 규칙보다 우선
  const devoted = isDevotedTo(character, player, playerId);
  if (status === "request_in") {
    await updatePlayer(playerId, (st) => {
      st.follows[characterId] = { status: "mutual", since: Date.now() };
    });
  }
  // 수준·궁합이 안 맞으면 읽고 답하지 않는다 (읽씹)
  // 친구(맞팔)·연인·요청 수락된 사이는 읽씹하지 않는다. 읽씹은 모르는 사람에게만 (맞팔인데 궁합 때문에 안 읽으면 채팅이 죽은 것처럼 보인다)
  const base = nudge || isPartner || devoted || !stranger ? 0 : compat.ignoreChance * (affinity >= 60 ? 0.4 : 1);
  // 모르는 사람의 DM: 성격이 닫혀 있을수록, 호감도가 낮을수록 읽씹. 외모가 좋거나 이상형이면 답한다
  const ignoreChance = devoted ? 0 : stranger ? (followsBack(character, player) ? Math.min(base, 0.1) : Math.min(0.95, base + strangerReserve(character) + (affinity < 20 ? 0.15 : 0))) : base;
  if (Math.random() < ignoreChance) {
    if (!nudge) await updatePlayer(playerId, (st) => closePlan(st, characterId, input.planRev));
    return { kind: "ignored", affinity };
  }

  const face = player.face
    ? `얼굴 인상: ${FACE_TYPES.slice()
        .sort((a, b) => player.face!.types[b] - player.face!.types[a])
        .slice(0, 2)
        .join("·")}. ${player.face.summary}`
    : "";
  // 방금 한 선물·데이트 신청은 이번 답장에 반영하고 지운다
  const action = player.actions?.[characterId];
  const actionText = action && Date.now() - action.at < 10 * 60_000 ? action.text : "";
  if (action) {
    await updatePlayer(playerId, (st) => {
      if (st.actions) delete st.actions[characterId];
    });
  }
  // 지금 하는 일·장소·오늘 옷·사진 습관 (대화와 사진이 서로 맞게)
  const context = await situationText(character);
  // 이 사람의 고정 타이핑 습관 + 지금 사이·상황
  const speech = speechProfileOf(character);
  // 말 높이 단계는 따로 기억한다: 한 번 말을 놓은 사이는 사이가 나빠져도 존댓말로 돌아가지 않고 차갑게 반말 (호감도만으로 정하지 않음)
  const byAffinity = isPartner ? 3 : stranger || affinity < 20 ? 0 : affinity < 40 ? 1 : affinity < 65 ? 2 : 3;
  const stage = stranger ? byAffinity : Math.max(byAffinity, Math.min(2, player.speechStage?.[characterId] ?? 0));
  if (!stranger && byAffinity > (player.speechStage?.[characterId] ?? -1)) {
    await updatePlayer(playerId, (st) => {
      (st.speechStage ??= {})[characterId] = Math.max(st.speechStage[characterId] ?? 0, byAffinity);
    });
  }
  // 기분 상함: 12시간이 지나면 풀린다. 2 이상이면 한동안 냉담·짧게
  const irr = player.irritation?.[characterId];
  const irritated = !devoted && !!irr && Date.now() - irr.at < 12 * 3600_000 && irr.level >= 2;
  // 대화 피로: 최근 30분 동안 상대가 보낸 메시지가 많으면 답이 짧아지고 슬슬 마무리하려 한다
  const recentLog = await readDmLog(playerId, characterId);
  const since = Date.now() - 30 * 60_000;
  const burst = recentLog.filter((m) => m.role === "user" && m.at > since).length;
  const tired = burst >= 25;
  const speechSit = { stage, stranger, activity: context, mood: (!stranger && affinity < 15) || irritated ? ("annoyed" as const) : tired ? ("tired" as const) : null };
  // 장기 기억 (이 사람과의 실제 DM에서만) — 새 메시지가 쌓였으면 백그라운드로 갱신
  const memory = await memoryText(playerId, characterId);
  maybeUpdateMemory(playerId, characterId, character.name);
  const relation = [
    actionText,
    memory,
    `[당신의 취향 (속으로만 앎)]\n${idealPrompt(idealOf(character))}`,
    IDEAL_RULE,
    devoted ? devotionBlock(player.profile?.nickname ?? "", !!character.isAdult && !!player.adultOk) : attitudeFor(compat),
    // 내 SNS에 실제로 있는 것 (없는 게시물을 봤다고 말하지 않게). 상대가 나를 팔로우하면 비공개여도 보인다
    snsFacts(player, { follower: status === "mutual" || status === "follower" }),
    stranger ? "[메시지 요청] 사용자는 아직 서로 팔로우하지 않은 사람입니다. 모르는 사람에게서 온 DM처럼 반응하세요 (경계하거나, 궁금해하거나, 성격대로). 마음에 들면 대화를 이어 갑니다." : "",
    isPartner ? "[연인] 사용자는 당신의 연인입니다. 연인답게 다정하고 질투도 합니다." : "",
    dateMoodText(player, characterId, character.isAdult),
    irritated ? "[기분] 최근 대화에서 기분이 상해 있다. 아직 안 풀렸다: 짧고 건조하게, 쉽게 웃어 주지 않는다. 사과를 받으면 조금씩 풀린다." : "",
    tired ? "[대화 피로] 방금까지 오래 연락해서 좀 지쳤다. 답이 짧아지고, 자연스럽게 마무리하려 한다 (나중에 얘기하자, 나 씻으러 감 등)." : "",
    !isPartner && player.breakups?.[characterId]
      ? `[헤어진 사이] ${new Date(player.breakups[characterId].at + 9 * 3600_000).toISOString().slice(0, 10)}에 헤어졌다: ${player.breakups[characterId].reason}. 아직 마음이 정리되지 않았거나 상처가 있다. 냉담하고 짧게, 쉽게 풀어 주지 않는다. 예전처럼 다정하게 굴지 않는다.`
      : "",
    isBirthday(player) ? "[생일] 오늘은 사용자의 생일입니다. 친한 사이라면 대화 중에 자연스럽게 축하하세요. 호감도가 낮으면 모를 수도 있습니다." : "",
    player.reputation < 50 ? "[소문] 사용자에게 바람을 피웠다는 소문이 돌고 있습니다. 경계하고 쉽게 마음을 주지 않습니다." : "",
    toneRule({ charGender: genderOf(character), playerGender: player.profile?.gender, romance: compat.romance || devoted, affinity, partner: isPartner, stranger }),
    // 말투 프로필(존댓말 단계·대답 표현·유행어 성향) + 비슷한 상황의 DM 예시 (레퍼런스 V2)
    dmStyleBlock(character, { affinity, stranger, partner: isPartner, stage, lastUser: [...input.messages].reverse().find((m) => m.role === "user")?.content ?? "" }),
    speechBlock(speech, speechSit),
    (compat.romance || devoted) && (affinity >= 70 || devoted) && !isPartner ? "[고백] 호감도가 높습니다. 사용자가 고백하면 받아 줄 수 있고, 분위기가 좋으면 먼저 사귀자고 할 수도 있습니다." : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  // TODO(3단계): 오래된 메시지는 요약으로 대체
  const history = input.messages.slice(-MAX_HISTORY);
  const contents: Content[] = [
    ...(character.origin === "crowd" || !player.memories[characterId] ? [] : [{ role: "model" as const, parts: [{ text: character.greeting }] }]),
    ...history.map((m) => ({
      role: m.role,
      // 사진: 누가 보냈는지와 사진 내용(내가 보낸 사진은 설명이 붙어 있다)을 같이 넣어, 실제로 보고 반응하게
      parts: [{ text: m.image ? `${m.content}\n(${m.role === "user" ? "사용자가" : "내가"} 사진을 보냄${m.imageNote ? `: ${m.imageNote}` : ""})`.trim() : m.content || "(사진을 보냄)" }],
    })),
    ...(nudge ? [{ role: "user" as const, parts: [{ text: NUDGE[nudge].replace("__INTENT__", REACH_INTENTS[Math.floor(Math.random() * REACH_INTENTS.length)]) }] }] : []),
  ];
  // 답장 직전 말투 확인: 긴 지시보다 바로 앞에 있는 말이 더 잘 지켜진다. 마지막 말에 체크리스트를 붙인다
  const lastPart = contents[contents.length - 1]?.parts?.[0];
  if (contents[contents.length - 1]?.role === "user" && lastPart && lastPart.text) lastPart.text = `${lastPart.text}\n\n${TONE_CHECK}`;
  const config: GenerateContentConfig = {
    systemInstruction: buildSystemInstruction(character, {
      // 순종 설정 캐릭터는 사진 부탁도 들어준다
      affinity: devoted ? Math.max(affinity, 60) : affinity,
      devoted,
      memory: player.memories[characterId],
      player: [describeProfile(player.profile), face].filter(Boolean).join("\n"),
      story,
      relation,
      context,
    }),
    temperature: 0.9,
    // 캐릭터 대화는 빠른 응답이 중요해서 생각(thinking)을 최소로 둔다
    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    // 프롬프트가 길어 생각(thinking)이 출력 한도를 먹으면 본문이 비어 답장이 사라졌다: 넉넉히
    maxOutputTokens: 8192,
    safetySettings: safetyFor(character.isAdult),
  };

  const finish = async (full: string): Promise<ReplyDone> => {
    const meta = splitMeta(full);
    // 호감도 변화는 서버에 기록 (브라우저가 조작할 수 없게). 이상형에 맞는 얼굴이면 호감도가 빨리 오른다
    const raw = nudge ? 0 : meta.affinity > 0 ? Math.round(meta.affinity * compat.boost) : meta.affinity;
    const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
    let delta = raw;
    let coupled = false;
    const next = await updatePlayer(playerId, (st) => {
      if (!nudge) closePlan(st, characterId, input.planRev);
      // 하루에 오를 수 있는 호감도는 한 사람당 최대 12 (대화를 많이 하거나 같은 칭찬을 반복한다고 계속 오르지 않게)
      if (delta > 0) {
        const g = ((st.affinityToday ??= {})[characterId] ??= { date: today, gained: 0 });
        if (g.date !== today) Object.assign(g, { date: today, gained: 0 });
        delta = Math.max(0, Math.min(delta, 12 - g.gained));
        g.gained += delta;
      }
      st.affinity[characterId] = clampAffinity((st.affinity[characterId] ?? affinity) + delta);
      // 기분 상함: 깎이면 쌓이고, 좋은 말이 오가면 하나씩 풀린다 (12시간 지나면 처음부터)
      if (!nudge && raw !== 0) {
        const cur = (st.irritation ??= {})[characterId];
        const lv = cur && Date.now() - cur.at < 12 * 3600_000 ? cur.level : 0;
        st.irritation[characterId] = { level: Math.max(0, raw < 0 ? lv + (raw <= -3 ? 2 : 1) : lv - 1), at: Date.now() };
      }
      if (!nudge) st.lastChat[characterId] = Date.now();
      const others = st.partners.filter((p) => p !== characterId);
      // 연인이 있는데 다른 사람과 플러팅 → 바람 지수
      if (others.length && compat.romance && delta > 0 && st.affinity[characterId] >= 40) st.flirts[characterId] = (st.flirts[characterId] ?? 0) + 1;
      if (meta.couple && compat.romance && affinity >= 70 && !st.partners.includes(characterId)) {
        st.partners.push(characterId);
        coupled = true;
        // 다시 사귀면 헤어진 기록은 지운다
        if (st.breakups) delete st.breakups[characterId];
        if (others.length) st.flirts[characterId] = (st.flirts[characterId] ?? 0) + 3;
        notify(st, { kind: "info", text: `${character.name}님과 사귀기 시작했어요.${others.length ? " 그런데 이미 연인이 있죠… 들키지 않게 조심하세요." : ""}`, charId: characterId });
      }
      return st.affinity[characterId];
    });
    // 사진 규칙을 서버에서도 강제: 20 미만은 사진 없음, 50 미만은 전신 사진(ootd_full) 대신 항공샷
    let photo = meta.photo;
    if (affinity < 20) photo = null;
    else if (affinity < 50 && photo?.kind === "ootd_full") photo = { ...photo, kind: "ootd_top" };
    // 상대가 사진을 달라고 하지 않았는데 먼저 보내는 사진은 드물게 (매 답장마다 사진이 붙지 않게).
    // 사진을 빼면 '사진 찍어 보낼게' 같은 말풍선도 같이 빼서 보낸 척이 남지 않게 한다
    let body = meta.body;
    const asked = PHOTO_ASK_RE.test([...input.messages].reverse().find((m) => m.role === "user")?.content ?? "");
    if (photo && !asked && !nudge && Math.random() > 0.2) {
      photo = null;
      const kept = body.split(/\n\s*\n/).filter((b) => !/사진|찍어|찍고|보낼게|보내줄게|봐바|이거 봐/.test(b));
      if (kept.length) body = kept.join("\n\n");
    }
    // 이 사람의 타이핑 습관대로 살짝 손질 (변형 단어·띄어쓰기·웃음 빈도·말끝 부호)
    const text = applySpeechHabits(body, speech, speechSit, `${characterId}:${Date.now()}`);
    return { text, affinityDelta: delta, affinity: next, photo, story: Boolean(photo && meta.story), coupled };
  };

  return { kind: "ok", character, contents, config, finish };
}

/* ───────── 답장 시각이 되면 서버가 대신 보낸다 (화면을 보고 있든 말든) ───────── */

// 같은 답장 계획을 두 곳(서버 타이머·채팅방의 답장 받기)에서 동시에 만들면 같은 말이 두 번 온다.
// 모듈마다 따로 생기는 변수 대신 globalThis에 두고, 플레이어 파일에도 '만드는 중' 표시(claimedAt)를 잠금 안에서 걸어 한 곳만 통과시킨다.
const running = ((globalThis as unknown as { __darakReplyRunning?: Map<string, Promise<void>> }).__darakReplyRunning ??= new Map());
const CLAIM_MS = 3 * 60_000;
const norm = (t: string) => t.replace(/\s+/g, " ").trim();

/** 답장을 실제로 만들어 받은 편지함에 넣는다 (때가 된 계획만) */
export function deliverReply(playerId: string, characterId: string): Promise<void> {
  const key = `${playerId}:${characterId}`;
  const cur = running.get(key);
  if (cur) return cur;
  const job = (async () => {
    // 잠금 안에서 계획을 가져가며 '만드는 중'으로 표시 (이미 누가 만들고 있으면 건너뜀)
    const plan = await updatePlayer(playerId, (st) => {
      const p = st.replyPlans?.[characterId];
      if (!p || p.replyAt > Date.now() + 1000 || !p.history?.length) return null;
      if (p.claimedAt && Date.now() - p.claimedAt < CLAIM_MS) return null;
      p.claimedAt = Date.now();
      return structuredClone(p);
    });
    if (!plan) return;
    const release = () =>
      updatePlayer(playerId, (st) => {
        const p = st.replyPlans?.[characterId];
        if (p) delete p.claimedAt;
      });
    const c = await findCharacter(characterId, playerId);
    if (!c) {
      await updatePlayer(playerId, (st) => {
        delete st.replyPlans?.[characterId];
      });
      return;
    }
    try {
      // 이미 보냈지만 아직 화면에 안 붙은 답장(받은 편지함)도 대화 기록에 넣는다: 모르면 같은 말을 또 한다
      const st0 = await loadPlayer(playerId);
      const sentNotSeen = (st0.inbox[characterId] ?? []).filter((i) => !i.ignored && i.text).map((i) => i.text);
      const history = [...plan.history!];
      const known = new Set(history.filter((m) => m.role === "model").map((m) => norm(m.content)));
      const extra = sentNotSeen.flatMap((t) => t.split(/\n\s*\n/)).filter((b) => b.trim() && !known.has(norm(b)));
      if (extra.length) {
        const lastModel = history.findLastIndex((m) => m.role === "model");
        const firstUserAfter = history.findIndex((m, i) => i > lastModel && m.role === "user");
        const at = firstUserAfter < 0 ? history.length : firstUserAfter;
        history.splice(at, 0, { role: "model", content: extra.join("\n\n") });
      }
      const prep = await prepareReply({ playerId, character: c, messages: history, story: plan.story, planRev: plan.rev ?? 0 });
      if (prep.kind === "ignored") {
        await updatePlayer(playerId, (st) => {
          (st.inbox[characterId] ??= []).push({ text: "", at: Date.now(), ignored: true });
        });
        return;
      }
      const res = await getGemini().models.generateContent({ model: getModel(), contents: prep.contents, config: { ...prep.config, abortSignal: AbortSignal.timeout(90_000) } });
      // 빈 답장(본문·사진 없음)은 확정하지 않는다: 계획을 닫고 호감도를 바꾸기 전에 다시 시도로 돌린다
      const peek = splitMeta(res.text ?? "");
      if (!peek.body.trim() && !peek.photo) throw new Error(`EMPTY_REPLY finish=${res.candidates?.[0]?.finishReason ?? "?"} tokens=${res.usageMetadata?.thoughtsTokenCount ?? "?"}/${res.usageMetadata?.candidatesTokenCount ?? "?"}`);
      const done = await prep.finish(res.text ?? "");
      // 최근에 보낸 말풍선과 똑같은 말은 빼고 보낸다 (같은 말 반복 방지)
      const log = await readDmLog(playerId, characterId);
      const recent = new Set([...log.filter((m) => m.role === "model").slice(-15).map((m) => norm(m.content)), ...extra.map(norm), ...sentNotSeen.flatMap((t) => t.split(/\n\s*\n/)).map(norm)]);
      const text = done.text
        .split(/\n\s*\n/)
        .filter((b) => b.trim() && !recent.has(norm(b)))
        .join("\n\n");
      if (!text && !done.photo) return;
      // 답장 글은 바로 보내고, 사진은 따로 찍는다 (사진이 1분 넘게 걸려도 글과 다음 대화가 막히지 않게)
      const wantPhoto = done.photo && (DM_PHOTO_KINDS as readonly string[]).includes(done.photo.kind) ? done.photo : null;
      await updatePlayer(playerId, (st) => {
        if (text) (st.inbox[characterId] ??= []).push({ text, at: Date.now(), reply: true });
        if (wantPhoto) (st.photoJobs ??= {})[characterId] = { state: "queued", kind: wantPhoto.kind, at: Date.now() };
        notify(st, { kind: "dm", text: `${c.name}님이 메시지를 보냈어요.`, charId: characterId });
      });
      if (wantPhoto) void sendDmPhoto(playerId, c, wantPhoto, done.story, done.affinity, plan.history);
    } catch (err) {
      console.error("답장 만들기 실패", characterId, err instanceof Error ? err.message : err);
      // 잠시 뒤 다시 (세 번까지)
      await updatePlayer(playerId, (st) => {
        const p = st.replyPlans?.[characterId];
        if (!p) return;
        delete p.claimedAt;
        p.tries = (p.tries ?? 0) + 1;
        if (p.tries >= 3) delete st.replyPlans![characterId];
        else p.replyAt = Date.now() + 30_000 * p.tries;
      });
    } finally {
      // 계획이 남아 있으면(답장을 쓰는 동안 새 메시지가 와서 이어서 답할 때) 다음 차례를 위해 표시를 푼다
      await release().catch(() => {});
    }
  })().finally(() => running.delete(key));
  running.set(key, job);
  return job;
}

/** 사진 요청 말에서 사진 종류를 고른다 (모델이 고른 종류보다 사용자가 콕 집은 종류가 먼저) */
function kindFromRequest(asked: string, fallback: DmPhotoKind): DmPhotoKind {
  if (/전신|ootd|코디|옷\s?(입은|보여|사진)|머\s?입(었|엇)|뭐\s?입(었|엇)|오늘\s?옷/i.test(asked)) return /거울/.test(asked) ? "mirror" : "ootd_full";
  if (/거울/.test(asked)) return "mirror";
  if (/셀카|얼굴|얼빡|셀피/.test(asked)) return "selfie";
  if (/친구랑|같이\s?찍/.test(asked)) return "friend";
  return fallback;
}

/**
 * DM 사진 작업: 찍어서 다 되면 받은 편지함에 사진만 따로 넣는다. 실패하면 보낸 척하지 않고 실패를 말한다.
 * 상태(photoJobs)는 플레이어 파일에 있어서, 새로고침하거나 다른 화면에 갔다 와도 '사진 보내는 중'이 이어지고 결과가 남는다.
 */
async function sendDmPhoto(playerId: string, c: Character, photo: { kind: string; scene: string }, story: boolean, affinity: number, history: DmTurn[] | undefined) {
  const setState = (state: "generating" | "validating") =>
    updatePlayer(playerId, (st) => {
      const j = st.photoJobs?.[c.id];
      if (j) j.state = state;
    }).catch(() => {});
  // 사용자가 최근에 한 사진 요청(마지막 말이 '응 보내줘'여도 그 앞의 실제 요청을 놓치지 않게)
  const asked = photoAsk(history);
  const kind = kindFromRequest(asked, photo.kind as DmPhotoKind);
  let image: string | undefined;
  try {
    await setState("generating");
    const shot = await takePhoto(c, { kind, scene: photoScene(photo.scene, history), purpose: "dm", allowReuse: !asked, affinity });
    await setState("validating");
    image = shot.url;
    if (story && !shot.reused && shot.meta.makeup !== "bare") {
      await addStory({ characterId: c.id, date: todayKST(), condition: "chat", situation: photo.scene, caption: "", image: shot.url }).catch(() => {});
    }
  } catch (err) {
    console.error("DM 사진 실패", c.id, err instanceof Error ? err.message : err);
  }
  await updatePlayer(playerId, (st) => {
    delete st.photoJobs?.[c.id];
    if (image) (st.inbox[c.id] ??= []).push({ text: "", at: Date.now(), image, reply: true });
    else (st.inbox[c.id] ??= []).push({ text: ["아 사진이 안 올라가네ㅠ 이따 다시 보낼게", "헐 사진 전송 실패함 이따 보내줄게", "아 사진 안 보내져 잠만"][Math.floor(Math.random() * 3)], at: Date.now() });
    notify(st, { kind: "dm", text: `${c.name}님이 ${image ? "사진을" : "메시지를"} 보냈어요.`, charId: c.id });
  });
}

/** 이 플레이어의 때가 된 답장을 모두 보낸다 */
export async function deliverDueReplies(playerId: string) {
  let s = await loadPlayer(playerId);
  const now = Date.now();
  // 예전에 몇 시간 뒤로 잡혀 있던 답장은 짧게 다시 잡는다
  const stale = Object.entries(s.replyPlans ?? {}).filter(([, p]) => p.replyAt - now > 12 * 60_000);
  if (stale.length) {
    s = await updatePlayer(playerId, (st) => {
      for (const [id] of stale) {
        const cur = st.replyPlans?.[id];
        if (!cur) continue;
        cur.readAt = Math.min(cur.readAt, now + 60_000 + Math.random() * 120_000);
        cur.replyAt = cur.readAt + replyGap(unanswered(cur.history ?? []).length, cur.history ?? []);
      }
      return st;
    });
  }
  await Promise.all(
    Object.entries(s.replyPlans ?? {})
      .filter(([, p]) => p.replyAt <= now && p.history?.length)
      .map(([id]) => deliverReply(playerId, id)),
  );
}

const PLAYERS_DIR = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "players");

/** 서버가 켜져 있는 동안 주기적으로 모든 플레이어의 때가 된 답장을 보낸다 */
export function startReplyTicker(everyMs = 15_000) {
  const g = globalThis as unknown as { __darakReplyTicker?: ReturnType<typeof setInterval> };
  if (g.__darakReplyTicker) return;
  g.__darakReplyTicker = setInterval(async () => {
    try {
      const files = await readdir(PLAYERS_DIR).catch(() => [] as string[]);
      for (const f of files) {
        if (!f.endsWith(".json")) continue;
        await healMissingPlans(f.slice(0, -5)).catch((e) => console.error("답장 복구 실패", e));
        await deliverDueReplies(f.slice(0, -5)).catch((e) => console.error("답장 보내기 실패", e));
        await proactiveDms(f.slice(0, -5)).catch((e) => console.error("먼저 연락 실패", e));
      }
    } catch (err) {
      console.error("답장 타이머 오류", err);
    }
  }, everyMs);
}

/**
 * 관심 있는 사람은 먼저 다가온다: 맞팔 중이고 마음이 있으면 (연인·호감 높음·궁합 좋음) 한참 대화가 없을 때 먼저 말을 건다.
 * 티커가 15초마다 부르고, 확률로 한 번에 한 명만 보낸다 (호감이 높을수록 자주).
 */
export async function proactiveDms(playerId: string) {
  const s = await loadPlayer(playerId);
  const now = Date.now();
  for (const [cid, f] of Object.entries(s.follows)) {
    if (f.status !== "mutual") continue;
    if (s.replyPlans?.[cid] || (s.inbox[cid]?.length ?? 0) > 0) continue; // 이미 할 말·보낼 말이 있다
    if (now - (s.lastChat[cid] ?? 0) < 20 * 60_000) continue; // 방금 대화했으면 기다린다
    const aff = s.affinity[cid] ?? 0;
    const partner = s.partners.includes(cid);
    if (!partner && aff < 40) continue;
    const c = await findCharacter(cid, playerId);
    if (!c) continue;
    const romance = compatFor(c, s).romance;
    const interested = partner || aff >= 70 || (aff >= 50 && romance) || (aff >= 40 && romance && (s.lastChat[cid] ?? 0) === 0);
    if (!interested) continue;
    // 15초마다 확인: 연인·호감 높음은 약 1시간에 한 번, 그 밖은 약 3시간에 한 번쯤
    const p = partner || aff >= 70 ? 1 / 240 : 1 / 720;
    if (Math.random() >= p) continue;
    // 실제 DM 기록 (없는 대화를 지어내지 않게). 내가 먼저 보낸 말에 아직 답이 없으면 또 보내지 않는다
    const log = await readDmLog(playerId, cid);
    const last = log.at(-1);
    if (last?.role === "model" && now - last.at < 8 * 3600_000) continue;
    const history: DmTurn[] = log.slice(-40).map(({ role, content, image, imageNote }) => ({ role, content, image, imageNote }));
    try {
      const prep = await prepareReply({ playerId, character: c, messages: history, nudge: "reach" });
      if (prep.kind !== "ok") return;
      const res = await getGemini().models.generateContent({ model: getModel(), contents: prep.contents, config: { ...prep.config, abortSignal: AbortSignal.timeout(90_000) } });
      const done = await prep.finish(res.text ?? "");
      if (!done.text) return;
      await updatePlayer(playerId, (st) => {
        (st.inbox[cid] ??= []).push({ text: done.text, at: Date.now() });
        notify(st, { kind: "dm", text: `${c.name}님이 메시지를 보냈어요.`, charId: cid });
      });
    } catch (err) {
      console.error("먼저 보낸 DM 실패", cid, err instanceof Error ? err.message : err);
    }
    return; // 한 번에 한 명만
  }
}

/**
 * 안전장치: 내가 보낸 DM에 답장 계획도, 받은 편지함도 없이 2분 넘게 방치된 대화를 찾아 계획을 다시 잡는다.
 * (계획이 어떤 이유로든 사라지면 상대가 영영 답하지 않던 문제) 읽씹 표시가 있는 메시지, 6시간 넘게 지난 메시지는 건드리지 않는다.
 */
export async function healMissingPlans(playerId: string) {
  const dir = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "dmlog", playerId.replace(/[^a-zA-Z0-9_-]/g, "_"));
  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
  } catch {
    return;
  }
  const s = await loadPlayer(playerId);
  const now = Date.now();
  for (const f of files) {
    const cid = f.slice(0, -5);
    if (s.replyPlans?.[cid] || (s.inbox[cid]?.length ?? 0) > 0 || s.photoJobs?.[cid]) continue;
    const log = await readDmLog(playerId, cid);
    const last = log.at(-1);
    if (!last || last.role !== "user" || last.noReply) continue;
    const age = now - last.at;
    if (age < 2 * 60_000 || age > 6 * 3600_000) continue;
    // 그 뒤로 이미 답장을 만든 적이 있으면(대화 기록 동기화가 늦은 경우) 건너뜀
    if ((s.lastChat[cid] ?? 0) > last.at) continue;
    const c = await findCharacter(cid, playerId);
    if (!c) continue;
    const history: DmTurn[] = log.slice(-40).map(({ role, content, image, imageNote }) => ({ role, content, image, imageNote }));
    await updatePlayer(playerId, (st) => {
      if (st.replyPlans?.[cid] || (st.inbox[cid]?.length ?? 0) > 0) return;
      const p = planReply(c, st, history, Date.now());
      // 이미 한참 기다렸으니 너무 오래 끌지 않는다 (최대 3분)
      p.readAt = Math.min(p.readAt, Date.now() + 60_000);
      p.replyAt = Math.min(p.replyAt, p.readAt + 2 * 60_000);
      (st.replyPlans ??= {})[cid] = { ...p, history, rev: 0 };
      console.warn(`[답장 복구] ${playerId.slice(0, 8)} → ${cid}: 계획이 없어서 다시 잡음 (마지막 메시지 ${Math.round(age / 60000)}분 전)`);
    });
  }
}
