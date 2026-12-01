import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { ThinkingLevel } from "@google/genai";
import { readDmLog } from "./dmLog";
import { getGemini, getModel } from "./gemini";

// 장기 기억: 이 사람과 실제로 나눈 DM에서만 뽑은 사실을 구조화해 둔다 (최근 40개 대화 밖의 것도 기억하게).
// 다른 NPC와의 대화나 알려 주지 않은 정보는 섞지 않는다 (기록은 사람마다 따로).
// 파일: .data/dmmem/<playerId>/<characterId>.json

export type DmMemory = {
  /** 기록에서 몇 번째 메시지까지 정리했는지 */
  upTo: number;
  updatedAt: number;
  likes: string[];
  foods: string[];
  places: string[];
  jokes: string[];
  nicknames: string[];
  meetings: string[];
  promises: string[];
  conflicts: string[];
  dislikes: string[];
  changes: string[];
  phrases: string[];
  recent: string[];
};

const KEYS = ["likes", "foods", "places", "jokes", "nicknames", "meetings", "promises", "conflicts", "dislikes", "changes", "phrases", "recent"] as const;
const LABEL: Record<(typeof KEYS)[number], string> = {
  likes: "상대 취향",
  foods: "상대가 좋아하는 음식·음료",
  places: "상대가 자주 가는 곳",
  jokes: "우리끼리 한 농담",
  nicknames: "서로 부르는 별명",
  meetings: "실제로 만난 일",
  promises: "약속",
  conflicts: "다툼과 그 이유",
  dislikes: "상대가 싫어하는 것·하지 말라고 한 것",
  changes: "사이가 변한 계기",
  phrases: "상대 특유의 말버릇",
  recent: "최근 중요한 얘기",
};

const DIR = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "dmmem");
const safe = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "_");
const file = (p: string, c: string) => path.join(DIR, safe(p), `${safe(c)}.json`);
const empty = (): DmMemory => ({ upTo: 0, updatedAt: 0, likes: [], foods: [], places: [], jokes: [], nicknames: [], meetings: [], promises: [], conflicts: [], dislikes: [], changes: [], phrases: [], recent: [] });

export async function readMemory(playerId: string, charId: string): Promise<DmMemory> {
  try {
    return { ...empty(), ...JSON.parse(await readFile(file(playerId, charId), "utf8")) };
  } catch {
    return empty();
  }
}

/** 프롬프트에 넣는 기억 (실제 대화에서 나온 것만) */
export async function memoryText(playerId: string, charId: string): Promise<string> {
  const m = await readMemory(playerId, charId);
  const lines = KEYS.filter((k) => m[k].length).map((k) => `- ${LABEL[k]}: ${m[k].join(" / ")}`);
  if (!lines.length) return "";
  return `[이 사람과의 DM에서 실제로 나온 것 — 기억]\n${lines.join("\n")}\n(여기 없는 일은 기억하는 척하지 않는다. 자연스러울 때만 꺼낸다: 예) 상대 "카페 갔다 왔어" → "또 아이스라떼?")`;
}

const running = ((globalThis as unknown as { __darakMemRun?: Set<string> }).__darakMemRun ??= new Set());

/** 새 메시지가 충분히 쌓이면(16개) 백그라운드로 기억을 갱신한다 */
export function maybeUpdateMemory(playerId: string, charId: string, charName: string) {
  const key = `${playerId}:${charId}`;
  if (running.has(key)) return;
  running.add(key);
  (async () => {
    const [log, mem] = await Promise.all([readDmLog(playerId, charId), readMemory(playerId, charId)]);
    if (log.length - mem.upTo < 16) return;
    const fresh = log.slice(Math.max(mem.upTo, log.length - 120));
    const convo = fresh.map((m) => `${m.role === "user" ? "상대" : charName}: ${m.image ? `${m.content} (사진${m.imageNote ? `: ${m.imageNote}` : ""})` : m.content}`).join("\n");
    const prev = Object.fromEntries(KEYS.map((k) => [k, mem[k]]));
    const prompt = `아래는 '${charName}'(나)와 '상대'의 실제 DM입니다. 나중에 대화할 때 기억할 사실만 정리하세요.
규칙: 대화에 실제로 나온 것만. 추측·창작 금지. 항목마다 짧은 구절로 최대 6개, 최신 것을 남기고 오래되거나 바뀐 건 고치거나 뺀다. 없으면 빈 배열.
항목: ${KEYS.map((k) => `${k}(${LABEL[k]})`).join(", ")}
이전 기억(JSON): ${JSON.stringify(prev)}
새 대화:
${convo}
JSON 하나로만 답하세요: {${KEYS.map((k) => `"${k}": []`).join(", ")}}`;
    const res = await getGemini().models.generateContent({
      model: getModel(),
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { responseMimeType: "application/json", temperature: 0.2, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }, maxOutputTokens: 2048, abortSignal: AbortSignal.timeout(60_000) },
    });
    const j = JSON.parse((res.text ?? "{}").replace(/^```json|```$/g, "").trim());
    const next: DmMemory = { ...empty(), upTo: log.length, updatedAt: Date.now() };
    for (const k of KEYS) next[k] = Array.isArray(j[k]) ? j[k].map((x: unknown) => String(x).slice(0, 80)).filter(Boolean).slice(0, 6) : mem[k];
    const f = file(playerId, charId);
    await mkdir(path.dirname(f), { recursive: true });
    const tmp = `${f}.${Date.now()}.tmp`;
    await writeFile(tmp, JSON.stringify(next));
    await rename(tmp, f);
  })()
    .catch((e) => console.error("[기억] 갱신 실패", charId, e instanceof Error ? e.message : e))
    .finally(() => running.delete(key));
}
