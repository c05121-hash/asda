import { HarmBlockThreshold, HarmCategory, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import { clampAffinity, describeProfile, getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { getGemini, getModel } from "@/lib/gemini";
import { genderOf, idealOf } from "@/lib/characters";
import { attitudeFor, FACE_TYPES, IDEAL_RULE, idealPrompt } from "@/lib/compat";
import { buildSystemInstruction, splitMeta, toneRule } from "@/lib/prompt";
import { situationText } from "@/lib/outfit";
import { compatFor, followsBack, isBirthday, notify, strangerReserve } from "@/lib/sim";
import { findCharacter } from "@/lib/store";
import { todayKST } from "@/lib/events";
import { loadClock } from "@/lib/clock";
import { isAdultPlace } from "@/lib/gifts";

const MAX_HISTORY = 40;

const bodySchema = z.object({
  characterId: z.string().min(1).max(64),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "model"]),
        content: z.string().max(4000),
        image: z.string().optional(),
      }),
    )
    .max(500),
  // 스토리에 답장하는 경우 그 스토리 내용
  story: z.string().max(600).optional(),
  // 사용자가 말이 없을 때 캐릭터가 먼저 보내는 메시지
  //  idle: 대화가 끊김 → 지금 하는 일을 말하거나 일상 사진 / typing: 입력 중이다가 지움 → "자?" 같은 반응
  //  date: 방금 데이트를 마침 → 상대가 먼저 데이트 후 DM
  nudge: z.enum(["idle", "typing", "date"]).optional(),
});

const NUDGE: Record<"idle" | "typing" | "date", string> = {
  date: "[상황 안내 — 사용자 메시지 아님] 방금 사용자와 데이트를 마치고 헤어져 집에 왔습니다. 당신이 먼저 DM을 보내세요. 아래 [데이트 후] 분위기대로, 성격과 말투에 맞게 두세 마디. affinity는 0.",
  idle: "[상황 안내 — 사용자 메시지 아님] 사용자가 한동안 답이 없습니다. 당신이 먼저 짧게 말을 거세요. 지금 무엇을 하고 있는지(장소·시간대에 맞게, 예: PC방이면 게임 화면, 카페면 음료) 말하고, 호감도가 20 이상이면 그 모습을 daily 사진으로 보내도 좋습니다. 재촉하거나 서운해하는 건 호감도와 성격에 맞게. affinity는 0.",
  typing: "[상황 안내 — 사용자 메시지 아님] 사용자가 메시지를 한참 입력하다가 보내지 않고 지웠습니다(입력 중 표시가 떴다가 사라짐). 그걸 눈치챈 것처럼 가볍게 반응하세요. 예: '뭐야 쓰다 말았어?', '자?', '할 말 있음 해 ㅋㅋ'. 성격과 호감도에 맞게 한두 마디. affinity는 0.",
};

/** 오늘 데이트를 한 뒤의 대화 분위기. 19세 이상 확인을 켠 계정이면 야릇한 말을 주고받는다 */
function afterDateText(place: string, adult: boolean) {
  if (!adult) return `[데이트 후] 오늘 사용자와 ${place} 데이트를 했습니다. 즐거웠던 순간을 떠올리며 평소보다 다정하게 말합니다.`;
  if (isAdultPlace(place))
    return "[데이트 후] 오늘 사용자와 모텔에서 단둘이 밤을 보냈습니다(성인끼리 합의한 관계). 그 여운이 남아 야릇한 말을 주고받습니다: 함께 있던 순간과 스킨십을 은근히 떠올리고, 설렘·부끄러움·아쉬움을 드러내고, 다음에 또 보자고 유혹하듯 말합니다. 성격과 말투에 맞게, 실제 연인끼리 DM하듯 자연스럽게.";
  return `[데이트 후] 오늘 사용자와 ${place} 데이트를 했습니다. 설렘이 남아 있어 손잡기·눈 마주침 같은 순간을 떠올리며 은근히 야릇한 플러팅을 섞습니다. 성격에 맞게.`;
}

// 성인 캐릭터는 성적 표현 필터를 끈다. 위험 행위(DANGEROUS_CONTENT)는 항상 기본 차단 유지.
// Google의 정책상 끌 수 없는 필터(아동 안전 등)는 이 설정과 관계없이 동작한다.
function safetyFor(isAdult: boolean) {
  return [
    {
      category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
      threshold: isAdult ? HarmBlockThreshold.OFF : HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
    },
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: isAdult ? HarmBlockThreshold.OFF : HarmBlockThreshold.BLOCK_ONLY_HIGH },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
  ];
}

/**
 * 응답은 NDJSON 스트림:
 *   {"d":"글자 조각"} ... (메타 줄은 빼고 보냄)
 *   {"done":true,"text":"최종 본문","affinityDelta":n,"affinity":n,"photo":{kind,scene}|null,"story":bool}
 */
export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }
  const { characterId, messages, story, nudge } = parsed.data;

  await loadClock();
  const playerId = await getPlayerId();
  const character = await findCharacter(characterId, playerId);
  if (!character) {
    return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
  }
  // DM은 누구에게나 보낼 수 있다. 맞팔이 아니면 '메시지 요청'으로 가고, 성향·호감도에 따라 읽씹당할 수 있다
  const player = await loadPlayer(playerId);
  const status = player.follows[characterId]?.status;
  const stranger = status !== "mutual" && status !== "request_in";
  const affinity = player.affinity[characterId] ?? (stranger ? 10 : 20);
  const last = messages.at(-1);
  // 샘플 단계: 사용자별 메시지 한도 없음. 한 번에 보내는 글자 수만 제한.
  const encoder0 = new TextEncoder();
  const quiet = () =>
    new Response(encoder0.encode(JSON.stringify({ done: true, text: "", affinityDelta: 0, affinity, photo: null, story: false }) + "\n"), {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
    });
  const breakup = player.breakups?.[characterId];
  const brokeUp = Boolean(breakup) && !player.partners.includes(characterId);
  // 오늘 한 데이트 (데이트 후 분위기, 데이트 후 먼저 DM)
  const today = todayKST();
  const dateToday = player.dates?.findLast((d) => d.charId === characterId && d.status === "done" && d.date === today);
  if (nudge === "date") {
    // 데이트 후 DM은 그 데이트마다 한 번만
    if (!dateToday || dateToday.followed) return quiet();
    await updatePlayer(playerId, (st) => {
      const d = st.dates?.find((x) => x.id === dateToday.id);
      if (d) d.followed = true;
    });
  } else if (nudge) {
    // 먼저 말 걸기는 내 말에 대한 답 뒤에서 한 번만. 헤어진 사이거나 상대가 연달아 보낸 뒤에는 조용히 넘어간다
    const li = messages.findLastIndex((m) => m.role === "user");
    const tail = li < 0 ? messages.length : messages.length - 1 - li;
    if (affinity < 20 || brokeUp || li < 0 || tail === 0 || tail > 4) return quiet();
  } else if (!last || last.role !== "user" || !last.content.trim() || last.content.length > 2000) {
    return Response.json({ error: "메시지는 2,000자까지 보낼 수 있습니다." }, { status: 400 });
  }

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
  const ignoreChance = stranger
    ? followsBack(character, player)
      ? Math.min(base, 0.1)
      : Math.min(0.95, base + strangerReserve(character) + (affinity < 20 ? 0.15 : 0))
    : base;
  if (Math.random() < ignoreChance) {
    return new Response(encoder0.encode(JSON.stringify({ done: true, ignored: true, text: "", affinityDelta: 0, affinity, photo: null, story: false }) + "\n"), {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
    });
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
    stranger ? "[메시지 요청] 사용자는 아직 서로 팔로우하지 않은 사람입니다. 모르는 사람에게서 온 DM처럼 반응하세요 (경계하거나, 궁금해하거나, 성격대로). 마음에 들면 대화를 이어 갑니다." : "",
    isPartner ? "[연인] 사용자는 당신의 연인입니다. 연인답게 다정하고 질투도 합니다." : "",
    dateToday ? afterDateText(dateToday.place, Boolean(player.adult)) : "",
    brokeUp
      ? breakup!.cheated
        ? "[이별] 당신은 사용자가 바람피운 걸 알고 직접 헤어지자고 했습니다(대화 기록의 이별 메시지는 당신이 보낸 것). 아직 상처받고 화가 나 있어 냉담합니다. 사용자가 진심으로 사과하고 노력하면 조금씩 풀릴 수 있습니다."
        : "[이별] 당신과 사용자는 최근 헤어졌습니다. 어색하고 거리를 둡니다."
      : "",
    isBirthday(player) ? "[생일] 오늘은 사용자의 생일입니다. 친한 사이라면 대화 중에 자연스럽게 축하하세요. 호감도가 낮으면 모를 수도 있습니다." : "",
    player.reputation < 50 ? "[소문] 사용자에게 바람을 피웠다는 소문이 돌고 있습니다. 경계하고 쉽게 마음을 주지 않습니다." : "",
    toneRule({ charGender: genderOf(character), playerGender: player.profile?.gender, romance: compat.romance, affinity }),
    compat.romance && affinity >= 70 && !isPartner ? "[고백] 호감도가 높습니다. 사용자가 고백하면 받아 줄 수 있고, 분위기가 좋으면 먼저 사귀자고 할 수도 있습니다." : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  // TODO(3단계): 오래된 메시지는 요약으로 대체
  const history = messages.slice(-MAX_HISTORY);
  const contents = [
    ...(character.origin === "crowd" || !player.memories[characterId] ? [] : [{ role: "model" as const, parts: [{ text: character.greeting }] }]),
    ...history.map((m) => ({
      role: m.role,
      parts: [{ text: m.image ? `${m.content}\n(사진을 보냄)`.trim() : m.content || "(사진을 보냄)" }],
    })),
    ...(nudge ? [{ role: "user" as const, parts: [{ text: NUDGE[nudge] }] }] : []),
  ];

  // 지금 하는 일·장소·오늘 옷·사진 습관 (대화와 사진이 서로 맞게)
  const context = await situationText(character);

  let stream: AsyncGenerator<{ text?: string }>;
  try {
    stream = await getGemini().models.generateContentStream({
      model: getModel(),
      contents,
      config: {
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
        abortSignal: req.signal,
        safetySettings: safetyFor(character.isAdult),
      },
    });
  } catch (err) {
    console.error("Gemini 호출 실패", err);
    const status = (err as { status?: number }).status === 429 ? 429 : 502;
    const error =
      status === 429
        ? "지금 대화 요청이 많아요. 잠시 후 다시 보내 주세요."
        : "캐릭터가 답하지 못했어요. 잠시 후 다시 보내 주세요.";
    return Response.json({ error }, { status });
  }

  const encoder = new TextEncoder();
  const line = (o: unknown) => encoder.encode(JSON.stringify(o) + "\n");
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let full = "";
      let sent = 0;
      try {
        for await (const chunk of stream) {
          if (!chunk.text) continue;
          full += chunk.text;
          // "<<" 이후(메타 줄)는 보내지 않는다. 경계가 조각 사이에 걸칠 수 있어 마지막 1글자는 보류.
          const cut = full.indexOf("<<");
          const safeEnd = cut >= 0 ? cut : Math.max(sent, full.length - 1);
          if (safeEnd > sent) {
            controller.enqueue(line({ d: full.slice(sent, safeEnd) }));
            sent = safeEnd;
          }
        }
        const meta = splitMeta(full);
        // 호감도 변화는 서버에 기록 (브라우저가 조작할 수 없게)
        // 이상형에 맞는 얼굴이면 호감도가 빨리 오른다
        const delta = nudge ? 0 : meta.affinity > 0 ? Math.round(meta.affinity * compat.boost) : meta.affinity;
        let coupled = false;
        const next = await updatePlayer(playerId, (st) => {
          st.affinity[characterId] = clampAffinity((st.affinity[characterId] ?? affinity) + delta);
          if (!nudge) st.lastChat[characterId] = Date.now();
          const others = st.partners.filter((p) => p !== characterId);
          // 연인이 있는데 다른 사람과 플러팅 → 바람 지수
          if (others.length && compat.romance && delta > 0 && st.affinity[characterId] >= 40) {
            st.flirts[characterId] = (st.flirts[characterId] ?? 0) + 1;
          }
          if (meta.couple && compat.romance && affinity >= 70 && !st.partners.includes(characterId)) {
            st.partners.push(characterId);
            if (st.breakups) delete st.breakups[characterId];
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
        controller.enqueue(
          line({ done: true, text: meta.body, affinityDelta: delta, affinity: next, photo, story: Boolean(photo && meta.story), coupled }),
        );
      } catch (err) {
        if (!req.signal.aborted) console.error("스트리밍 중단", err);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
