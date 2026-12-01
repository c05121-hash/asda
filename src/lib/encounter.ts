import "server-only";
import { Type } from "@google/genai";
import { builtinCharacters, type Character } from "./characters";
import { ACTIVITIES } from "./events";
import { getGemini, getModel } from "./gemini";
import { describeProfile, type Encounter, type PlayerState } from "./player";

const choiceSchema = {
  type: Type.OBJECT,
  properties: {
    text: { type: Type.STRING, description: "플레이어가 고를 수 있는 행동/대사 (한 문장)" },
    fit: { type: Type.STRING, enum: ["good", "neutral", "bad"] },
  },
  required: ["text", "fit"],
};

const encounterSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "이벤트 제목 (15자 이내)" },
    scene: { type: Type.STRING, description: "2인칭 현재형 상황 묘사 3~5문장. 마지막은 플레이어가 선택해야 하는 순간" },
    heroineHint: { type: Type.STRING, description: "새로 등장하는 인물을 한 줄로 (새 인물일 때만)" },
    choices: { type: Type.ARRAY, items: choiceSchema, minItems: "3", maxItems: "3" },
    outcomes: {
      type: Type.OBJECT,
      properties: {
        good: { type: Type.STRING, description: "good 선택 결과 2~3문장. 상대가 플레이어를 마음에 들어 하며 SNS 계정을 서로 팔로우하게 됨" },
        neutral: { type: Type.STRING, description: "neutral 선택 결과 2~3문장. 서로 이름이나 계정 정도만 알게 되고 헤어짐" },
        bad: { type: Type.STRING, description: "bad 선택 결과 2~3문장. 상대가 불편해하며 자리를 뜸" },
      },
      required: ["good", "neutral", "bad"],
    },
  },
  required: ["title", "scene", "choices", "outcomes"],
};

function describeHeroine(c: Character) {
  return [
    `이름: ${c.name} (${c.age}세, ${c.job})`,
    `소개: ${c.description}`,
    `성격: ${c.personality}`,
    `취미: ${c.hobbies?.join(", ")}`,
    `좋아하는 대처: ${c.unlock?.approach}`,
    `싫어하는 대처: ${c.unlock?.dislikes}`,
  ].join("\n");
}

/** 오늘 고른 활동으로 만날 수 있는 기존 히로인 (아직 맞팔이 아닌 사람) */
export function candidatesFor(activity: string, s: PlayerState) {
  return builtinCharacters.filter(
    (c) => c.unlock?.activities.includes(activity) && s.follows[c.id]?.status !== "mutual",
  );
}

export async function generateEncounter(activityId: string, s: PlayerState, dayNo: number): Promise<Encounter> {
  const activity = ACTIVITIES.find((a) => a.id === activityId);
  if (!activity) throw new Error("BAD_ACTIVITY");

  // 조건에 맞는 기존 히로인이 있으면 75% 확률로 그 사람이, 아니면 새 인물이 등장한다
  const pool = candidatesFor(activityId, s);
  const heroine = pool.length > 0 && Math.random() < 0.75 ? pool[Math.floor(Math.random() * pool.length)] : null;
  const alreadyMet = heroine && s.follows[heroine.id];

  const prompt = `현실 사회를 시뮬레이션하는 연애·인간관계 게임의 오늘 이벤트를 만드세요.
게임 ${dayNo}일차. 플레이어가 오늘 고른 활동: "${activity.label}" (${activity.hint}).

[플레이어]
${describeProfile(s.profile) || "정보 없음"}

${
  heroine
    ? `[오늘 마주칠 인물]\n${describeHeroine(heroine)}\n${alreadyMet ? "두 사람은 전에 한 번 마주친 적이 있다." : "두 사람은 처음 만난다."}\n\n선택지 3개 중 정확히 하나는 이 인물이 좋아하는 대처(good), 하나는 무난한 대처(neutral), 하나는 싫어하는 대처(bad)로 만드세요. 순서는 섞으세요.`
    : `[오늘 마주칠 인물]\n이 활동에서 자연스럽게 만날 법한, 플레이어와 처음 만나는 새로운 성인 인물(만 19세 이상)을 한 명 등장시키세요. 이름은 밝히지 말고 외모·분위기·직업을 짐작할 수 있게만 묘사하세요. heroineHint에 그 사람을 한 줄로 적으세요.\n선택지 3개는 good, neutral, bad를 하나씩, 순서를 섞어서.`
}

규칙: 현실적인 한국 일상. 과장된 우연이나 범죄·위험 상황은 피하세요. 모든 인물은 성인입니다. 선택지에 good/neutral/bad를 드러내는 표현은 쓰지 마세요.`;

  const res = await getGemini().models.generateContent({
    model: getModel(),
    contents: prompt,
    config: { responseMimeType: "application/json", responseSchema: encounterSchema, temperature: 1 },
  });
  const data = JSON.parse(res.text ?? "{}");
  if (!Array.isArray(data.choices) || data.choices.length < 3) throw new Error("BAD_ENCOUNTER");
  return {
    activity: activityId,
    title: String(data.title),
    scene: String(data.scene),
    choices: data.choices.slice(0, 3).map((c: { text: string; fit: string }) => ({
      text: String(c.text),
      fit: (["good", "neutral", "bad"].includes(c.fit) ? c.fit : "neutral") as "good" | "neutral" | "bad",
    })),
    outcomes: data.outcomes,
    characterId: heroine?.id ?? null,
    heroineHint: heroine ? undefined : String(data.heroineHint ?? ""),
  };
}

const setupSchema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING, description: "한국 이름" },
    age: { type: Type.INTEGER, description: "19 이상" },
    job: { type: Type.STRING },
    hobbies: { type: Type.ARRAY, items: { type: Type.STRING }, maxItems: "3" },
    tagline: { type: Type.STRING, description: "40자 이내 한 줄 소개" },
    description: { type: Type.STRING, description: "외모와 배경 포함 3~4문장" },
    personality: { type: Type.STRING },
    speechStyle: { type: Type.STRING },
    scenario: { type: Type.STRING, description: "플레이어와 DM을 주고받게 된 상황" },
    greeting: { type: Type.STRING, description: "처음 DM으로 보내는 메시지 (문자처럼 짧게, 지문 없이)" },
    exampleDialogues: { type: Type.STRING, description: "사용자: … / 이름: … 형식 2번 주고받기" },
    tags: { type: Type.ARRAY, items: { type: Type.STRING }, maxItems: "3" },
  },
  required: ["name", "age", "job", "tagline", "description", "personality", "speechStyle", "scenario", "greeting"],
};

/** AI 세팅: 이벤트 맥락(또는 짧은 콘셉트)으로 히로인 설정 초안을 만든다 */
export async function generateHeroineSetup(input: { hint?: string; scene?: string; concept?: string; gender?: "남성" | "여성" }, profile: string) {
  const prompt = `연애·인간관계 시뮬레이션 게임에 나올 새 인물(히로인)의 설정을 만드세요.
${input.scene ? `[만난 상황]\n${input.scene}\n` : ""}${input.hint ? `[인물 단서]\n${input.hint}\n` : ""}${input.concept ? `[원하는 콘셉트]\n${input.concept}\n` : ""}${input.gender ? `[성별]\n${input.gender}\n` : ""}${profile ? `[플레이어]\n${profile}\n` : ""}
규칙: 반드시 만 19세 이상 성인. 현실에 있을 법한 직업과 취미, 뚜렷한 성격과 말투. 실존 인물이나 기존 작품 캐릭터를 따라 하지 마세요. 모두 한국어로.`;
  const res = await getGemini().models.generateContent({
    model: getModel(),
    contents: prompt,
    config: { responseMimeType: "application/json", responseSchema: setupSchema, temperature: 1 },
  });
  const d = JSON.parse(res.text ?? "{}");
  return {
    name: String(d.name ?? "").slice(0, 30),
    age: Math.max(19, Number(d.age) || 22),
    job: String(d.job ?? "").slice(0, 40),
    hobbies: (d.hobbies ?? []).map(String).slice(0, 5),
    tagline: String(d.tagline ?? "").slice(0, 60),
    description: String(d.description ?? "").slice(0, 1000),
    personality: String(d.personality ?? "").slice(0, 1000),
    speechStyle: String(d.speechStyle ?? "").slice(0, 500),
    scenario: String(d.scenario ?? "").slice(0, 1000),
    greeting: String(d.greeting ?? "").slice(0, 1000),
    exampleDialogues: String(d.exampleDialogues ?? "").slice(0, 2000),
    tags: (d.tags ?? []).map(String).slice(0, 5),
  };
}
