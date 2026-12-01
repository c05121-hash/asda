import "server-only";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Character } from "./characters";

// DM 말투 엔진: 캐릭터별 말투 프로필(존댓말 단계·대답 표현·유행어 성향) + 상황에 맞는 예시 몇 개를 프롬프트에 넣는다.
// 예시는 src/data/dm-style의 창작 예시(사용자가 준 레퍼런스 V2). 그대로 베끼지 않고 문체만 참고하게 한다.
// 학창시절 예시는 쓰지 않는다 (모든 캐릭터가 성인).

type Turn = { role: "user" | "character"; messages: string[] };
type Example = { id: string; age_group: string; scenario: string; relationship: string; voice: string; turns: Turn[] };
type Anti = { id: string; context: string; user_message: string; avoid: string; prefer: string[] };
type Progression = { id: string; voice: string; snapshots: { relationship: string; register: string; user_message: string; character_messages: string[] }[] };

const DIR = path.join(process.cwd(), "src", "data", "dm-style");
const load = <T,>(f: string): T[] => {
  try {
    return readFileSync(path.join(DIR, f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as T);
  } catch {
    return [];
  }
};
let cache: { ex: Example[]; anti: Anti[]; prog: Progression[] } | null = null;
const data = () => (cache ??= { ex: load<Example>("dm_examples.jsonl").filter((e) => e.age_group.startsWith("adult")), anti: load<Anti>("anti_ai_examples.jsonl"), prog: load<Progression>("relationship_progressions.jsonl") });

const h = (s: string) => parseInt(createHash("md5").update(s).digest("hex").slice(0, 8), 16);

/* ───────── 캐릭터별 말투 프로필 ───────── */

type Persona = "cute" | "playful" | "dry" | "calm" | "polite";
function personaOf(c: Character): Persona {
  const t = `${c.personality} ${c.speechStyle} ${c.tagline}`;
  if (/존댓말을? (선호|유지|씀)|예의 바른|깍듯|정중/.test(t)) return "polite";
  if (/애교|귀여|러블리|다정|상냥|사랑스/.test(t)) return "cute";
  if (/장난|활발|유쾌|수다|발랄|에너지|밈|드립|털털/.test(t)) return "playful";
  if (/무뚝뚝|무심|시크|건조|쿨|말수|단답|도도|차가/.test(t)) return "dry";
  return "calm";
}

const YES: Record<Persona, string[][]> = {
  // 단계별(낯섦 → 조금 친함 → 친함 → 가까움) 대답 표현
  cute: [["네", "넵"], ["넹", "넵ㅋㅋ"], ["응", "웅"], ["웅", "웅웅", "응응"]],
  playful: [["네", "넵"], ["넵ㅋㅋ", "넹"], ["응", "ㅇㅇ"], ["응", "엉", "ㅇㅇ"]],
  dry: [["네"], ["네", "넵"], ["응", "어"], ["어", "엉", "응"]],
  calm: [["네"], ["네", "넵"], ["응"], ["응", "웅"]],
  polite: [["네"], ["네", "넵"], ["네", "넹"], ["네", "넹", "응"]],
};
const SLANG: Record<Persona, string> = {
  cute: "가끔 '헐', '아 진짜', '개좋아', '개귀엽다' 정도. 유행어는 아주 가끔.",
  playful: "'개웃겨', '아니ㅋㅋㅋ', '뭐래', 'ㄹㅇ', 'ㅇㅈ', '개에바', '레전드', '폼 미쳤네' 같은 말을 상황에 맞을 때 자연스럽게 (한 메시지에 하나 이하).",
  dry: "유행어는 거의 안 씀. 'ㅇㅇ', 'ㄱㅊ', '그냥', '몰라' 같은 담백한 단답.",
  calm: "구어체는 쓰되 유행어는 드묾. '아 그래?', '그니까', '헐' 정도.",
  polite: "유행어는 거의 안 씀. 편해져도 '~요'를 붙이는 편.",
};

/** 관계 단계 0~3: 낯섦 / 조금 친함 / 친함(말 놓기 시작) / 가까움 */
function stageOf(affinity: number, opts: { stranger: boolean; partner: boolean }) {
  if (opts.partner) return 3;
  if (opts.stranger || affinity < 20) return 0;
  if (affinity < 40) return 1;
  if (affinity < 65) return 2;
  return 3;
}
const REGISTER = (p: Persona, stage: number) => {
  if (p === "polite") return ["존댓말 (짧고 자연스럽게, 고객센터식 정중함 금지)", "편한 존댓말 ('~요', '넹', '~요오')", "편한 존댓말 유지 (존댓말을 좋아하는 성격이라 말을 잘 안 놓음)", "다정한 존댓말 또는 가끔 반존대"][stage];
  return ["존댓말 (짧고 자연스럽게: '네', '아 진짜요?', '그래요?' — 고객센터식 정중함 금지)", "편한 존댓말·가벼운 반존대 ('넹', '넵ㅋㅋ', '아 그래요?', '좋아요오')", "반존대에서 반말로 넘어가는 중 (말 놓은 지 얼마 안 돼 가끔 '~요'가 섞여도 됨)", "편한 반말"][stage];
};

/* ───────── 예시 고르기 ───────── */

const REL_STAGE: [RegExp, number][] = [
  [/낯선|관심 낮은/, 0],
  [/호감 조금|조금 친해짐|존댓말 유지/, 1],
  [/친해지는 중|말 놓|친한 사이/, 2],
  [/호감 높|매우 가까움|연인/, 3],
];
const exStage = (rel: string) => REL_STAGE.find(([re]) => re.test(rel))?.[1] ?? 1;
const VOICE_WORDS: Record<Persona, RegExp> = { cute: /애정|다정|부드|귀여|애교/, playful: /장난|활발|밈|털털|유쾌/, dry: /무심|담백|무뚝뚝|건조|경계/, calm: /차분|담백|부드/, polite: /존댓말|차분|정중/ };

function overlap(a: string, b: string) {
  const ta = new Set(a.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length >= 2));
  let n = 0;
  for (const w of b.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/)) if (w.length >= 2 && ta.has(w)) n++;
  return n;
}

const fmt = (e: Example) => e.turns.map((t) => t.messages.map((m) => `${t.role === "user" ? "상대" : "나"}: ${m}`).join("\n")).join("\n");

/**
 * 이번 답장에 넣을 말투 지시: 캐릭터 말투 프로필 + 비슷한 상황의 예시 4개 + AI 말투 대비 2개.
 * lastUser: 상대의 마지막 메시지 (상황이 비슷한 예시를 고르는 데 쓴다)
 */
export function dmStyleBlock(c: Character, o: { affinity: number; stranger: boolean; partner: boolean; lastUser: string; busy?: string; /** 기억해 둔 말 높이 단계 (주면 호감도 대신 이걸로) */ stage?: number }): string {
  const { ex, anti, prog } = data();
  const p = personaOf(c);
  const stage = o.stage ?? stageOf(o.affinity, o);
  const yes = YES[p][stage];
  const seed = `${c.id}:${o.lastUser}`;
  const scored = ex
    .map((e) => {
      const ds = Math.abs(exStage(e.relationship) - stage);
      let v = 10 - ds * 4 + (VOICE_WORDS[p].test(e.voice) ? 3 : 0) + overlap(o.lastUser, `${e.scenario} ${fmt(e)}`) * 2;
      v += (h(`${seed}:${e.id}`) % 100) / 100; // 같은 점수면 매번 조금 다르게
      return [e, v] as const;
    })
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([e]) => e);
  const antis = anti
    .map((a) => [a, overlap(o.lastUser, a.user_message) + (h(`${seed}:${a.id}`) % 100) / 100] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([a]) => a);
  // 같은 성격의 관계 변화 예시 한 줄 (단계별로 같은 질문에 어떻게 달라지는지)
  const pr = prog.find((x) => VOICE_WORDS[p].test(x.voice)) ?? prog[h(c.id) % Math.max(1, prog.length)];
  const progLine = pr ? pr.snapshots.map((s) => `${s.relationship}(${s.register}): ${s.character_messages.join(" / ")}`).join(" → ") : "";

  return [
    "[말투 — 이 캐릭터의 말투 프로필]",
    `- 지금 사이: ${["낯선 사이", "조금 친해진 사이", "친해지는 사이", "가까운 사이"][stage]} → 말투: ${REGISTER(p, stage)}.`,
    `- 대답 표현은 주로 ${yes.map((y) => `'${y}'`).join(", ")} 중에서 (매번 같은 걸 쓰지 말 것).`,
    `- 구어체·유행어: ${SLANG[p]}`,
    p === "dry" ? "- 호감도가 높아도 원래 무뚝뚝한 성격이라 담백하고 짧다. 애교 부리지 않는다." : "",
    "- 한 번 말을 놓았으면 계속 그 말투를 유지한다. 기분이 상하면 존댓말로 돌아가는 대신 단답·표현 감소로 거리를 둔다.",
    o.busy ? `- 지금 ${o.busy}: 답이 더 짧고 성의가 덜할 수 있다.` : "",
    "- 진지한 고민 얘기면 단답으로 자르지 말고 몇 마디 더 해도 된다. 그래도 상담사처럼 분석·요약·교훈은 하지 않는다.",
    "- 실제로 사진을 보내지 않았으면 '보냈어', '어때?'처럼 보낸 척하지 않는다 (사진은 사진 줄로만 보낸다).",
    progLine ? `[같은 성격이 친해지며 변하는 예 — 참고만]\n${progLine}` : "",
    "[문체 참고 예시 — 상황·장소·내용은 가져오지 말고 말투·길이·리듬만 참고. 문장을 그대로 쓰지 말 것]",
    ...scored.map((e, i) => `예시 ${i + 1} (${e.relationship}, ${e.voice}):\n${fmt(e)}`),
    "[이렇게 쓰지 말 것 → 이런 느낌으로]",
    ...antis.map((a) => `상대: ${a.user_message}\n✗ ${a.avoid}\n✓ ${a.prefer.join(" / ")}`),
  ]
    .filter(Boolean)
    .join("\n");
}
