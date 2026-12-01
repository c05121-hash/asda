import "server-only";
import { createHash } from "node:crypto";
import type { Character } from "./characters";

// 캐릭터마다 고정된 '타이핑 습관'.
// 같은 단어라도 사람마다 쓰는 변형이 다르다 (됐어/됏어/댓어/댓서). 어떤 사람은 맞춤법을 잘 지키고, 어떤 사람은 거의 안 띄운다.
// 습관은 캐릭터 ID와 성격으로 정해져서 늘 같다 (새로 만드는 캐릭터는 저장도 한다).
// 1) 프롬프트에 이 사람의 습관(쓰는 변형 단어·웃음·띄어쓰기·길이)을 넣고
// 2) 답장 뒤에 이 사람이 고른 변형 단어·띄어쓰기·웃음 빈도만 가볍게 맞춘다 (숫자·시간·고유명사·사진 줄은 건드리지 않음)

export type SpeechProfile = {
  /** 0~1: 맞춤법을 지키는 정도 (높을수록 표준어) */
  spellingAccuracy: number;
  /** 0~1: 띄어쓰기를 지키는 정도 */
  spacingAccuracy: number;
  /** 0~1: 받침 ㅆ→ㅅ (있어→잇어) 같은 습관을 쓰는 정도 */
  finalConsonantSimplification: number;
  /** 0~1: 소리 나는 대로 (괜찮아→갠차나, 알겠어→알게써) */
  phoneticSpellingFrequency: number;
  /** 0~1: 줄임말 (ㅇㅇ, ㄱㅊ, 낼, 잠만) */
  abbreviationFrequency: number;
  /** 0~1: 유행어·비속어 (개-, ㄹㅇ, 에바) */
  slangFrequency: number;
  /** 0~1: 웃음(ㅋㅋ) 빈도. 낮으면 정말 웃길 때만 */
  laughterFrequency: number;
  /** 0~1: 이모지 빈도 */
  emojiFrequency: number;
  /** 0~1: 애교 (웅, ~엉, 말끝 늘이기) */
  affectionFrequency: number;
  /** 0~1: 마침표·쉼표·느낌표를 쓰는 정도 */
  punctuationFrequency: number;
  /** 평균 말풍선 글자 수 */
  averageMessageLength: number;
  /** 0~1: 말풍선을 여러 개로 나눠 보내는 정도 */
  messageSplitFrequency: number;
  /** 0~1: 되묻는 질문 빈도 */
  questionFrequency: number;
  /** 0~1: 놀리기·장난 */
  teasingFrequency: number;
  /** 0~1: 존댓말을 고수하는 정도 (높을수록 말을 늦게 놓음) */
  formality: number;
  /** 0~1: 먼저 연락하는 정도 */
  initiative: number;
  /** 대답 습관 (응/엉/웅/어/ㅇㅇ…) */
  preferredAcknowledgements: string[];
  /** 자주 쓰는 표현 */
  preferredExpressions: string[];
  /** 거의 안 쓰는 표현 */
  avoidedExpressions: string[];
  /** 기본 표현 → 이 사람이 쓰는 변형 (표준형을 그대로 쓰는 단어는 없음) */
  preferredWordVariants: Record<string, string[]>;
  /** 그 밖의 타이핑 습관 (문장으로) */
  typingHabits: string[];
  humorStyle: string;
};

const h = (s: string) => parseInt(createHash("md5").update(s).digest("hex").slice(0, 8), 16);
/** 시드에서 0~1 난수 여러 개 */
function rngOf(seed: string) {
  let x = h(seed) || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 10_000) / 10_000;
  };
}
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * 표기 변형 (참고 자료를 종류별로 나눔). 자동 치환 사전이 아니라, 캐릭터마다 이 중 몇 개를 '자기 습관'으로 고른다.
 * kind: final = 받침 ㅆ→ㅅ · phonetic = 소리 나는 대로 · vowel = 모음 변형 · abbr = 줄임 · cute = 애교
 */
const VARIANTS: { base: string; kind: "final" | "phonetic" | "vowel" | "abbr" | "cute"; forms: string[] }[] = [
  { base: "됐어", kind: "final", forms: ["됏어"] },
  { base: "됐어", kind: "phonetic", forms: ["댓어", "댓서", "돼써"] },
  { base: "괜찮아", kind: "phonetic", forms: ["갠차나", "괜차나", "갠찮아"] },
  { base: "괜찮은데", kind: "phonetic", forms: ["갠찮은데", "괜찬은데"] },
  { base: "있어", kind: "final", forms: ["잇어"] },
  { base: "있어", kind: "phonetic", forms: ["이써"] },
  { base: "없었어", kind: "final", forms: ["없엇어"] },
  { base: "했어", kind: "final", forms: ["햇어"] },
  { base: "했어", kind: "phonetic", forms: ["해써"] },
  { base: "갔어", kind: "final", forms: ["갓어"] },
  { base: "왔어", kind: "final", forms: ["왓어"] },
  { base: "봤어", kind: "final", forms: ["봣어"] },
  { base: "먹었어", kind: "final", forms: ["먹엇어"] },
  { base: "먹었어", kind: "phonetic", forms: ["머거써"] },
  { base: "알겠어", kind: "final", forms: ["알겟어"] },
  { base: "알겠어", kind: "phonetic", forms: ["알게써"] },
  { base: "알았어", kind: "final", forms: ["알앗어"] },
  { base: "알았어", kind: "phonetic", forms: ["아랏어"] },
  { base: "모르겠어", kind: "final", forms: ["모르겟어"] },
  { base: "모르겠어", kind: "phonetic", forms: ["몰겟어", "몰게써"] },
  { base: "모르겠는데", kind: "phonetic", forms: ["몰겟는데"] },
  { base: "뭐라고", kind: "vowel", forms: ["머라고", "모라고"] },
  { base: "뭐라는 거야", kind: "phonetic", forms: ["머라능거야", "모라능거야", "머라는거임"] },
  { base: "뭐 해", kind: "vowel", forms: ["머해", "모해", "뭐함", "머함"] },
  { base: "뭐해", kind: "vowel", forms: ["머해", "모해", "뭐함", "머함"] },
  { base: "뭐 했어", kind: "vowel", forms: ["머햇어", "모해써"] },
  { base: "무슨 소리야", kind: "abbr", forms: ["먼소리야", "뭔소리"] },
  { base: "어떻게", kind: "abbr", forms: ["어케", "어떠케"] },
  { base: "어떡해", kind: "abbr", forms: ["어케해", "어카냐"] },
  { base: "그렇게", kind: "abbr", forms: ["글케", "그케"] },
  { base: "이렇게", kind: "abbr", forms: ["일케", "이케"] },
  { base: "그러니까", kind: "abbr", forms: ["그니까", "긍까", "그니깐"] },
  { base: "잠깐만", kind: "abbr", forms: ["잠만"] },
  { base: "내일", kind: "abbr", forms: ["낼"] },
  { base: "조금 이따", kind: "abbr", forms: ["좀이따", "좀따"] },
  { base: "하고 있어", kind: "abbr", forms: ["하고잇어", "하는중"] },
  { base: "보고 싶어", kind: "phonetic", forms: ["보고시퍼", "보구싶어"] },
  { base: "그렇잖아", kind: "phonetic", forms: ["글차나", "그러자나"] },
  { base: "재미있어", kind: "abbr", forms: ["재밋어", "잼써"] },
  { base: "귀여워", kind: "vowel", forms: ["기여워"] },
  { base: "귀여워", kind: "cute", forms: ["귀여웡"] },
  { base: "미안해", kind: "abbr", forms: ["미안", "먄"] },
  { base: "미안해", kind: "phonetic", forms: ["미아내"] },
  { base: "고마워", kind: "cute", forms: ["고마웡"] },
  { base: "고마워", kind: "abbr", forms: ["ㄱㅅ"] },
  { base: "진짜", kind: "abbr", forms: ["ㄹㅇ"] },
  { base: "왜 그래", kind: "cute", forms: ["왜그랭"] },
  { base: "맞아", kind: "phonetic", forms: ["마자"] },
  { base: "맞아", kind: "cute", forms: ["맞앙"] },
  { base: "아니 근데", kind: "abbr", forms: ["아니근데", "아근데"] },
];

const ACKS = [
  ["응", "어"],
  ["엉", "어"],
  ["웅", "응"],
  ["ㅇㅇ", "엉"],
  ["응", "ㅇㅇ"],
  ["어", "ㅇㅇ"],
];

const EXPRESSIONS = ["아 진짜", "헐", "엥", "에바야", "아몰라", "그니까", "아니잠만", "머래", "개웃김", "어쩌라고", "인정", "ㄹㅇ", "레전드", "아 맞다", "근데", "아니 근데"];

/** 성격 글에서 기본 성향을 읽는다 (성별·MBTI만으로 정하지 않는다) */
function cues(c: Character) {
  const t = `${c.personality} ${c.speechStyle} ${c.tagline} ${c.job ?? ""}`;
  return {
    polite: /존댓말|예의|깍듯|정중|차분하고 바른/.test(t),
    cute: /애교|귀여|러블리|다정|상냥/.test(t),
    playful: /장난|활발|유쾌|수다|발랄|에너지|밈|드립|털털|직설/.test(t),
    dry: /무뚝뚝|무심|시크|건조|쿨|말수|단답|도도|차가/.test(t),
    careful: /꼼꼼|완벽|모범|성실|교사|강사|간호|연구|변호|회계|공무/.test(t),
  };
}

/** 캐릭터의 타이핑 습관 (저장된 게 있으면 그것, 없으면 ID와 성격으로 정한 고정값) */
export function speechProfileOf(c: Character & { speechProfile?: SpeechProfile }): SpeechProfile {
  return c.speechProfile ?? deriveSpeechProfile(c);
}

export function deriveSpeechProfile(c: Character): SpeechProfile {
  const r = rngOf(`speech:${c.id}`);
  const k = cues(c);
  // 기본 정확도: 꼼꼼·정중하면 높고, 장난스럽거나 무심하면 낮게. 사람마다 고르게 퍼지도록 난수를 섞는다
  const spelling = clamp01(0.55 + (k.polite ? 0.25 : 0) + (k.careful ? 0.15 : 0) - (k.playful ? 0.2 : 0) - (k.dry ? 0.05 : 0) + (r() - 0.5) * 0.5);
  const spacing = clamp01(spelling - 0.1 + (r() - 0.5) * 0.4);
  const finalSimp = clamp01((1 - spelling) * (0.6 + r() * 0.8));
  const phonetic = clamp01((1 - spelling) * (0.4 + r() * 0.8) + (k.cute ? 0.1 : 0));
  const abbr = clamp01(0.3 + (k.dry ? 0.25 : 0) + (k.playful ? 0.15 : 0) - (k.polite ? 0.2 : 0) + (r() - 0.5) * 0.4);
  const slang = clamp01(0.2 + (k.playful ? 0.35 : 0) - (k.polite ? 0.15 : 0) - (k.careful ? 0.1 : 0) + (r() - 0.5) * 0.3);
  const laughter = clamp01(0.3 + (k.playful ? 0.25 : 0) + (k.cute ? 0.1 : 0) - (k.dry ? 0.25 : 0) + (r() - 0.5) * 0.4);
  const affection = clamp01(0.15 + (k.cute ? 0.45 : 0) - (k.dry ? 0.15 : 0) + (r() - 0.5) * 0.3);
  const punct = clamp01(0.25 + (k.polite ? 0.2 : 0) + (k.careful ? 0.15 : 0) - (k.playful ? 0.1 : 0) + (r() - 0.5) * 0.3);

  // 변형 단어: 받침·발음·모음·줄임·애교 성향에 따라 몇 개를 자기 습관으로 고른다 (같은 단어는 한 가지 결만)
  const wants = { final: finalSimp, phonetic, vowel: (1 - spelling) * 0.8, abbr, cute: affection };
  const variants: Record<string, string[]> = {};
  for (const v of VARIANTS) {
    if (variants[v.base]) continue;
    if (r() < wants[v.kind] * 0.9) {
      const pick = v.forms.filter(() => r() < 0.6);
      variants[v.base] = pick.length ? pick : [v.forms[Math.floor(r() * v.forms.length)]];
    }
  }
  const ack = k.cute ? (r() < 0.6 ? ["웅", "응"] : ["엉", "웅"]) : k.dry ? (r() < 0.5 ? ["어", "ㅇㅇ"] : ["응", "어"]) : ACKS[Math.floor(r() * ACKS.length)];
  const exprs = EXPRESSIONS.filter(() => r() < 0.25).slice(0, 4);
  const avoided = [
    laughter < 0.3 ? "평범한 말끝마다 붙는 ㅋㅋ" : "",
    affection < 0.25 ? "웅·자기야 같은 애교 말" : "",
    slang < 0.2 ? "개-, ㄹㅇ 같은 유행어" : "",
    "고객센터·상담원 말투",
  ].filter(Boolean);
  const habits = [
    spacing < 0.45 ? "짧은 말은 거의 붙여 씀 (나지금 집왓어)" : spacing < 0.7 ? "띄어쓰기를 대충 함" : "띄어쓰기는 대체로 지킴",
    punct < 0.3 ? "마침표·쉼표를 거의 안 씀" : "문장부호는 가끔",
    r() < 0.3 ? "말끝을 가끔 늘임 (그랭, 왜애)" : "",
    r() < 0.35 ? "짧은 말을 여러 번 끊어서 보냄" : "",
    abbr > 0.55 ? "ㅇㅇ·ㄴㄴ·ㄱㅊ 같은 초성 답을 씀" : "",
  ].filter(Boolean);
  const humor = k.playful ? "장난·드립, 친하면 놀림" : k.dry ? "무심한 한마디로 웃김" : k.cute ? "귀여운 리액션" : r() < 0.5 ? "상황 웃음 (웃길 때만 크게 웃음)" : "담백함";
  return {
    spellingAccuracy: +spelling.toFixed(2),
    spacingAccuracy: +spacing.toFixed(2),
    finalConsonantSimplification: +finalSimp.toFixed(2),
    phoneticSpellingFrequency: +phonetic.toFixed(2),
    abbreviationFrequency: +abbr.toFixed(2),
    slangFrequency: +slang.toFixed(2),
    laughterFrequency: +laughter.toFixed(2),
    emojiFrequency: +clamp01(0.1 + (k.cute ? 0.2 : 0) + (r() - 0.5) * 0.2).toFixed(2),
    affectionFrequency: +affection.toFixed(2),
    punctuationFrequency: +punct.toFixed(2),
    averageMessageLength: Math.round(6 + r() * 12 + (k.dry ? -3 : 0) + (k.playful ? 2 : 0)),
    messageSplitFrequency: +clamp01(0.3 + (k.playful ? 0.2 : 0) + (k.cute ? 0.15 : 0) - (k.dry ? 0.15 : 0) + (r() - 0.5) * 0.3).toFixed(2),
    questionFrequency: +clamp01(0.25 + (k.cute ? 0.1 : 0) - (k.dry ? 0.15 : 0) + (r() - 0.5) * 0.2).toFixed(2),
    teasingFrequency: +clamp01(0.2 + (k.playful ? 0.35 : 0) - (k.polite ? 0.15 : 0) + (r() - 0.5) * 0.2).toFixed(2),
    formality: +clamp01(0.35 + (k.polite ? 0.45 : 0) - (k.playful ? 0.15 : 0) + (r() - 0.5) * 0.2).toFixed(2),
    initiative: +clamp01(0.4 + (k.playful ? 0.2 : 0) + (k.cute ? 0.1 : 0) - (k.dry ? 0.2 : 0) + (r() - 0.5) * 0.3).toFixed(2),
    preferredAcknowledgements: ack,
    preferredExpressions: exprs,
    avoidedExpressions: avoided,
    preferredWordVariants: variants,
    typingHabits: habits,
    humorStyle: humor,
  };
}

/** 지금 상황 (활동·기분)에 따라 문체가 달라지는 정도 */
export type SpeechSituation = { stage: number; stranger: boolean; activity?: string; mood?: "annoyed" | "tired" | "excited" | "sleepy" | null };

function situational(sit: SpeechSituation): string {
  const a = sit.activity ?? "";
  if (sit.mood === "annoyed") return "지금 기분이 별로: 짧고 건조하게, 웃음 없이. 마침표로 거리감을 줘도 됨 (됐어. / 알아서해)";
  if (sit.mood === "sleepy" || /자는|잠|sleep/.test(a)) return "졸림: 말이 더 짧고 말끝이 흐려짐, 오타가 조금 늘어남";
  if (sit.mood === "tired") return "피곤함: 답이 짧아짐";
  if (sit.mood === "excited") return "신남: 연속으로 여러 개 보내고 같은 말을 반복하기도 함";
  if (/이동|지하철|버스|걷|운전|길|commut|transit/.test(a)) return "이동 중: 짧게, 오타가 조금 늘어남";
  if (/게임|pc방|PC방|롤|배그|game/.test(a)) return "게임 중: 축약형으로 짧게";
  if (/운동|헬스|러닝|gym|workout/.test(a)) return "운동 중: 짧은 메시지";
  if (/일|근무|업무|수업|강의|회사|office|work|lecture/.test(a)) return "일하는 중: 상대적으로 정확하게 쓰지만 짧게";
  return "";
}

/** 프롬프트에 넣는 이 사람의 타이핑 습관 */
export function speechBlock(p: SpeechProfile, sit: SpeechSituation): string {
  const close = sit.stage >= 2 && !sit.stranger;
  // 처음 연락하는 사이에는 습관이 덜 드러난다 (더 정중·정확)
  const loosen = sit.stranger || sit.stage === 0 ? 0.35 : sit.stage === 1 ? 0.7 : 1;
  const vars = Object.entries(p.preferredWordVariants);
  const level = (n: number) => (n * loosen < 0.25 ? "거의 안 함" : n * loosen < 0.5 ? "가끔" : n * loosen < 0.75 ? "자주" : "거의 항상");
  const laugh = p.laughterFrequency < 0.3 ? "정말 웃길 때만 (평범한 말에는 ㅋㅋ를 안 붙임). 웃길 땐 ㅋㅋㅋㅋㅋ처럼 길게" : p.laughterFrequency < 0.6 ? "웃긴 말에만 가끔. 매 문장에 붙이지 않음" : "자주 쓰는 편이지만 모든 말풍선에 붙이지는 않음";
  const sit2 = situational(sit);
  return [
    "[이 사람의 타이핑 습관 — 늘 같은 사람처럼]",
    `- 맞춤법: ${p.spellingAccuracy >= 0.75 ? "대체로 지킴" : p.spellingAccuracy >= 0.5 ? "대충 지킴" : "편하게 막 씀"}. 받침 줄이기(잇어·햇어) ${level(p.finalConsonantSimplification)}, 소리 나는 대로(갠차나·알게써) ${level(p.phoneticSpellingFrequency)}, 줄임말 ${level(p.abbreviationFrequency)}.`,
    vars.length && loosen > 0.5 ? `- 이 사람이 쓰는 변형 (표준형 대신 이걸 씀, 매번은 아님): ${vars.slice(0, 10).map(([b, f]) => `${b}→${f.join("/")}`).join(", ")}` : "",
    `- 띄어쓰기·문장부호: ${p.typingHabits.join(", ")}. 말끝에 마침표를 습관처럼 찍지 않는다 (화났을 때만 일부러).`,
    `- 웃음: ${laugh}.`,
    `- 대답: 주로 ${p.preferredAcknowledgements.map((a) => `'${a}'`).join(", ")}${close && p.affectionFrequency > 0.5 ? " (친하면 '웅'도)" : ""}.`,
    p.preferredExpressions.length ? `- 입버릇: ${p.preferredExpressions.join(", ")} (상황이 맞을 때만)` : "",
    `- 말풍선 길이: 보통 ${p.averageMessageLength}자 안팎, 한 글자·한 단어 답도 자연스러움 (엉 / 집 / 잠만 / 나중에). ${p.messageSplitFrequency > 0.45 ? "생각나는 대로 끊어서 여러 개 보내는 편." : "한두 개로 끝내는 편."}`,
    `- 되묻기: ${p.questionFrequency < 0.25 ? "잘 안 물어봄. 답만 하고 끝내도 됨" : "가끔. 모든 답장 끝에 질문을 붙이지 않음"}. 장난·놀림: ${level(p.teasingFrequency)}. 유머: ${p.humorStyle}.`,
    p.avoidedExpressions.length ? `- 안 쓰는 것: ${p.avoidedExpressions.join(", ")}` : "",
    sit2 ? `- 지금 상황: ${sit2}` : "",
    "- 정확해야 하는 것(약속 시간·금액·주소·이름·숫자)은 그대로 정확하게.",
    "- 상대가 맞춤법을 틀리거나 붙여 써도 뜻이 통하면 그냥 알아듣고 답한다 (교정·지적·'~라는 뜻이야?' 확인 금지). 정말 못 알아들었을 때만 이 사람답게 되묻는다 (엉? / 머라고? / 먼소리야).",
  ]
    .filter(Boolean)
    .join("\n");
}

/* ───────── 답장 뒤 가벼운 손질 ───────── */

/** 숫자·시간·영문·링크가 있는 말풍선은 손대지 않는다 */
const UNSAFE = /[0-9A-Za-z@#/:]|원|시\s?\d/;

/**
 * 이 사람의 습관에 맞게 말풍선을 살짝 고친다. 모델이 습관을 잘 따르면 거의 바뀌지 않는다.
 * - 이 사람이 고른 변형 단어만 (확률적으로) 바꾼다 — 모든 글자를 바꾸지 않는다
 * - 띄어쓰기를 안 하는 사람은 짧은 말풍선의 짧은 낱말을 붙인다
 * - 웃음을 안 쓰는 사람은 평범한 말풍선 끝의 ㅋㅋ를 줄인다
 * - 말끝 마침표·말줄임표 습관이 없는 사람은 뺀다 (화난 짧은 말 '됐어.'는 둔다)
 */
export function applySpeechHabits(text: string, p: SpeechProfile, sit: SpeechSituation, seed: string): string {
  if (!text.trim()) return text;
  const r = rngOf(`habit:${seed}`);
  const loosen = sit.stranger || sit.stage === 0 ? 0.3 : sit.stage === 1 ? 0.7 : 1;
  const bubbles = text.split(/\n\s*\n/);
  let laughsLeft = p.laughterFrequency < 0.3 ? (r() < 0.3 ? 1 : 0) : p.laughterFrequency < 0.6 ? 1 : 2;
  const out = bubbles.map((raw) => {
    let b = raw.trim();
    if (!b || UNSAFE.test(b)) return b;
    // 변형 단어 (이 사람이 고른 것만)
    for (const [base, forms] of Object.entries(p.preferredWordVariants)) {
      if (!b.includes(base)) continue;
      const kindRate = Math.max(p.finalConsonantSimplification, p.phoneticSpellingFrequency, p.abbreviationFrequency) * loosen;
      if (r() < kindRate) b = b.split(base).join(forms[Math.floor(r() * forms.length)]);
    }
    // 띄어쓰기: 짧은 말풍선에서 짧은 낱말을 뒤에 붙인다 (나 지금 집 왔어 → 나지금 집왓어 느낌)
    if (p.spacingAccuracy < 0.6 && b.length <= 16 && r() < (1 - p.spacingAccuracy) * loosen) {
      const w = b.split(" ");
      const merged: string[] = [];
      for (const x of w) {
        const prev = merged[merged.length - 1];
        // 한 글자 낱말(나·너·좀·왜·집·잘…)만 뒤에 붙인다 ('머해 넌'→'머해넌' 같은 어색한 붙임 방지)
        if (prev !== undefined && prev.length === 1) merged[merged.length - 1] = prev + x;
        else merged.push(x);
      }
      b = merged.join(" ");
    }
    // 웃음: 평범한 말풍선 끝의 ㅋㅋ는 이 사람 빈도만큼만
    const laugh = b.match(/(ㅋ{2,}|ㅎ{2,})$/);
    if (laugh && b.length > laugh[0].length) {
      if (laughsLeft > 0) laughsLeft--;
      else b = b.slice(0, -laugh[0].length).trimEnd();
    }
    // 말줄임표·마침표
    if (p.punctuationFrequency < 0.45) {
      // 말줄임표는 빼되, 뒤에 공백·문장부호가 오면 그냥 지우고 낱말 사이면 한 칸으로 (겹친 공백·' ?' 방지)
      b = b
        .replace(/\.{2,}|…/g, (m, i: number, all: string) => (i + m.length >= all.length || /[\s?!~ㅋㅎㅠ]/.test(all[i + m.length]) ? "" : " "))
        .replace(/ {2,}/g, " ")
        .replace(/ ([?!])/g, "$1");
      if (sit.mood !== "annoyed" && b.length > 4) b = b.replace(/[.。]$/, "");
    }
    return b.trim();
  });
  // 말풍선 수: 보통 3개까지 (끊어 보내는 습관이 강한 사람만 4개)
  return out.filter(Boolean).slice(0, p.messageSplitFrequency > 0.5 ? 4 : 3).join("\n\n");
}
