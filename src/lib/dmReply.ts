import "server-only";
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
import { replyGap } from "./replyTiming";
import { compatFor, followsBack, isBirthday, notify, snsFacts, strangerReserve } from "./sim";
import { findCharacter } from "./store";

// DM 답장 만들기. 화면이 열려 있을 때(스트리밍)와 서버가 대신 보낼 때(답장 시각이 되면) 같이 쓴다.

const MAX_HISTORY = 40;

export type Nudge = "idle" | "typing";
const NUDGE: Record<Nudge, string> = {
  idle: "[상황 안내 — 사용자 메시지 아님] 사용자가 한동안 답이 없습니다. 당신이 먼저 짧게 말을 거세요. 지금 무엇을 하고 있는지(장소·시간대에 맞게, 예: PC방이면 게임 화면, 카페면 음료) 말하고, 호감도가 20 이상이면 그 모습을 daily 사진으로 보내도 좋습니다. 재촉하거나 서운해하는 건 호감도와 성격에 맞게. affinity는 0.",
  typing: "[상황 안내 — 사용자 메시지 아님] 사용자가 메시지를 한참 입력하다가 보내지 않고 지웠습니다(입력 중 표시가 떴다가 사라짐). 그걸 눈치챈 것처럼 가볍게 반응하세요. 예: '뭐야 쓰다 말았어?', '자?', '할 말 있음 해 ㅋㅋ'. 성격과 호감도에 맞게 한두 마디. affinity는 0.",
};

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
  if (status === "request_in") {
    await updatePlayer(playerId, (st) => {
      st.follows[characterId] = { status: "mutual", since: Date.now() };
    });
  }
  // 수준·궁합이 안 맞으면 읽고 답하지 않는다 (읽씹)
  const base = nudge || isPartner || status === "request_in" ? 0 : compat.ignoreChance * (affinity >= 60 ? 0.4 : 1);
  // 모르는 사람의 DM: 성격이 닫혀 있을수록, 호감도가 낮을수록 읽씹. 외모가 좋거나 이상형이면 답한다
  const ignoreChance = stranger ? (followsBack(character, player) ? Math.min(base, 0.1) : Math.min(0.95, base + strangerReserve(character) + (affinity < 20 ? 0.15 : 0))) : base;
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
  const relation = [
    actionText,
    `[당신의 취향 (속으로만 앎)]\n${idealPrompt(idealOf(character))}`,
    IDEAL_RULE,
    attitudeFor(compat),
    // 내 SNS에 실제로 있는 것 (없는 게시물을 봤다고 말하지 않게). 상대가 나를 팔로우하면 비공개여도 보인다
    snsFacts(player, { follower: status === "mutual" || status === "follower" }),
    stranger ? "[메시지 요청] 사용자는 아직 서로 팔로우하지 않은 사람입니다. 모르는 사람에게서 온 DM처럼 반응하세요 (경계하거나, 궁금해하거나, 성격대로). 마음에 들면 대화를 이어 갑니다." : "",
    isPartner ? "[연인] 사용자는 당신의 연인입니다. 연인답게 다정하고 질투도 합니다." : "",
    isBirthday(player) ? "[생일] 오늘은 사용자의 생일입니다. 친한 사이라면 대화 중에 자연스럽게 축하하세요. 호감도가 낮으면 모를 수도 있습니다." : "",
    player.reputation < 50 ? "[소문] 사용자에게 바람을 피웠다는 소문이 돌고 있습니다. 경계하고 쉽게 마음을 주지 않습니다." : "",
    toneRule({ charGender: genderOf(character), playerGender: player.profile?.gender, romance: compat.romance, affinity }),
    // 말투 프로필(존댓말 단계·대답 표현·유행어 성향) + 비슷한 상황의 DM 예시 (레퍼런스 V2)
    dmStyleBlock(character, { affinity, stranger, partner: isPartner, lastUser: [...input.messages].reverse().find((m) => m.role === "user")?.content ?? "" }),
    compat.romance && affinity >= 70 && !isPartner ? "[고백] 호감도가 높습니다. 사용자가 고백하면 받아 줄 수 있고, 분위기가 좋으면 먼저 사귀자고 할 수도 있습니다." : "",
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
    ...(nudge ? [{ role: "user" as const, parts: [{ text: NUDGE[nudge] }] }] : []),
  ];
  // 지금 하는 일·장소·오늘 옷·사진 습관 (대화와 사진이 서로 맞게)
  const context = await situationText(character);
  const config: GenerateContentConfig = {
    systemInstruction: buildSystemInstruction(character, {
      affinity,
      memory: player.memories[characterId],
      player: [describeProfile(player.profile), face].filter(Boolean).join("\n"),
      story,
      relation,
      context,
    }),
    temperature: 0.9,
    // 캐릭터 대화는 빠른 응답이 중요해서 생각(thinking)을 최소로 둔다
    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    maxOutputTokens: 2048,
    safetySettings: safetyFor(character.isAdult),
  };

  const finish = async (full: string): Promise<ReplyDone> => {
    const meta = splitMeta(full);
    // 호감도 변화는 서버에 기록 (브라우저가 조작할 수 없게). 이상형에 맞는 얼굴이면 호감도가 빨리 오른다
    const delta = nudge ? 0 : meta.affinity > 0 ? Math.round(meta.affinity * compat.boost) : meta.affinity;
    let coupled = false;
    const next = await updatePlayer(playerId, (st) => {
      if (!nudge) closePlan(st, characterId, input.planRev);
      st.affinity[characterId] = clampAffinity((st.affinity[characterId] ?? affinity) + delta);
      if (!nudge) st.lastChat[characterId] = Date.now();
      const others = st.partners.filter((p) => p !== characterId);
      // 연인이 있는데 다른 사람과 플러팅 → 바람 지수
      if (others.length && compat.romance && delta > 0 && st.affinity[characterId] >= 40) st.flirts[characterId] = (st.flirts[characterId] ?? 0) + 1;
      if (meta.couple && compat.romance && affinity >= 70 && !st.partners.includes(characterId)) {
        st.partners.push(characterId);
        coupled = true;
        if (others.length) st.flirts[characterId] = (st.flirts[characterId] ?? 0) + 3;
        notify(st, { kind: "info", text: `${character.name}님과 사귀기 시작했어요.${others.length ? " 그런데 이미 연인이 있죠… 들키지 않게 조심하세요." : ""}`, charId: characterId });
      }
      return st.affinity[characterId];
    });
    // 사진 규칙을 서버에서도 강제: 20 미만은 사진 없음, 50 미만은 전신 사진(ootd_full) 대신 항공샷
    let photo = meta.photo;
    if (affinity < 20) photo = null;
    else if (affinity < 50 && photo?.kind === "ootd_full") photo = { ...photo, kind: "ootd_top" };
    return { text: meta.body, affinityDelta: delta, affinity: next, photo, story: Boolean(photo && meta.story), coupled };
  };

  return { kind: "ok", character, contents, config, finish };
}

/* ───────── 답장 시각이 되면 서버가 대신 보낸다 (화면을 보고 있든 말든) ───────── */

const running = new Map<string, Promise<void>>();

/** 한 사람에게 온 답장 계획이 때가 됐으면 답장을 만들어 받은 편지함에 넣는다. 이미 만드는 중이면 그걸 기다린다 */
export function deliverReply(playerId: string, characterId: string): Promise<void> {
  const key = `${playerId}:${characterId}`;
  const cur = running.get(key);
  if (cur) return cur;
  const job = (async () => {
    const s = await loadPlayer(playerId);
    const plan = s.replyPlans?.[characterId];
    if (!plan || plan.replyAt > Date.now() + 1000 || !plan.history?.length) return;
    const c = await findCharacter(characterId, playerId);
    if (!c) {
      await updatePlayer(playerId, (st) => {
        delete st.replyPlans?.[characterId];
      });
      return;
    }
    try {
      const prep = await prepareReply({ playerId, character: c, messages: plan.history, story: plan.story, planRev: plan.rev ?? 0 });
      if (prep.kind === "ignored") {
        await updatePlayer(playerId, (st) => {
          (st.inbox[characterId] ??= []).push({ text: "", at: Date.now(), ignored: true });
        });
        return;
      }
      const res = await getGemini().models.generateContent({ model: getModel(), contents: prep.contents, config: { ...prep.config, abortSignal: AbortSignal.timeout(90_000) } });
      const done = await prep.finish(res.text ?? "");
      if (!done.text && !done.photo) return;
      // 사진은 답장과 함께 지금 바로 찍어서 붙인다 (예전엔 대화방을 열 때 찍어서, 실패하면 '보낸 척'만 남았다)
      let image: string | undefined;
      let failed = false;
      if (done.photo && (DM_PHOTO_KINDS as readonly string[]).includes(done.photo.kind)) {
        try {
          const shot = await takePhoto(c, { kind: done.photo.kind as DmPhotoKind, scene: done.photo.scene, purpose: "dm", allowReuse: true, affinity: done.affinity });
          image = shot.url;
          if (done.story && !shot.reused && shot.meta.makeup !== "bare") {
            await addStory({ characterId: c.id, date: todayKST(), condition: "chat", situation: done.photo.scene, caption: "", image: shot.url }).catch(() => {});
          }
        } catch (err) {
          failed = true;
          console.error("DM 사진 실패", characterId, err instanceof Error ? err.message : err);
        }
      }
      const text = failed ? `${done.text}

${["아 사진이 안 올라가네ㅠ 이따 다시 보낼게", "헐 사진 전송 실패함ㅋㅋ 이따 보내줄게", "아 사진 안 보내져 잠만"][Math.floor(Math.random() * 3)]}`.trim() : done.text;
      await updatePlayer(playerId, (st) => {
        (st.inbox[characterId] ??= []).push({ text, at: Date.now(), image });
        notify(st, { kind: "dm", text: `${c.name}님이 메시지를 보냈어요.`, charId: characterId });
      });
    } catch (err) {
      console.error("답장 만들기 실패", characterId, err instanceof Error ? err.message : err);
      // 잠시 뒤 다시 (세 번까지)
      await updatePlayer(playerId, (st) => {
        const p = st.replyPlans?.[characterId];
        if (!p) return;
        p.tries = (p.tries ?? 0) + 1;
        if (p.tries >= 3) delete st.replyPlans![characterId];
        else p.replyAt = Date.now() + 30_000 * p.tries;
      });
    }
  })().finally(() => running.delete(key));
  running.set(key, job);
  return job;
}

/** 이 플레이어의 때가 된 답장을 모두 보낸다 */
export async function deliverDueReplies(playerId: string) {
  const s = await loadPlayer(playerId);
  const now = Date.now();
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
        await deliverDueReplies(f.slice(0, -5)).catch((e) => console.error("답장 보내기 실패", e));
      }
    } catch (err) {
      console.error("답장 타이머 오류", err);
    }
  }, everyMs);
}
