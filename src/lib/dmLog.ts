import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

// DM 기록을 서버에도 남긴다 (예전에는 브라우저 localStorage에만 있었다).
// - 브라우저가 지워지거나 연결이 끊겨도 기록이 남는다
// - 상대가 먼저 보내는 DM도 실제 대화 기록을 보고 쓴다 (기록 없이 쓰면 하지도 않은 얘기를 지어냈다)
// 플레이어 식별은 그대로 IP 기반 playerId. 파일: .data/dmlog/<playerId>/<characterId>.json

export type LogMsg = {
  id: string;
  role: "user" | "model";
  content: string;
  at: number;
  image?: string;
  imageNote?: string;
  noReply?: boolean;
};

const DIR = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "dmlog");
const MAX = 3000;
const safe = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "_");
const file = (playerId: string, charId: string) => path.join(DIR, safe(playerId), `${safe(charId)}.json`);

/** 메시지 고유 키: id가 없던 예전 기록은 역할·시각·내용 앞부분으로 (브라우저와 같은 규칙) */
export const msgKey = (m: { id?: string; role: string; at: number; content: string }) => m.id ?? `${m.role}:${m.at}:${m.content.slice(0, 24)}`;

export async function readDmLog(playerId: string, charId: string): Promise<LogMsg[]> {
  try {
    const j = JSON.parse(await readFile(file(playerId, charId), "utf8"));
    return Array.isArray(j?.messages) ? j.messages : [];
  } catch {
    return [];
  }
}

const locks = ((globalThis as unknown as { __darakDmLogLocks?: Map<string, Promise<unknown>> }).__darakDmLogLocks ??= new Map());

/** 기록에 더한다. 같은 키는 한 번만 (같은 요청을 다시 보내도 중복되지 않는다) */
type NewMsg = Omit<LogMsg, "id"> & { id?: string };
export async function appendDmLog(playerId: string, charId: string, msgs: NewMsg[]): Promise<number> {
  if (!msgs.length) return 0;
  const key = `${playerId}:${charId}`;
  const run = (locks.get(key) ?? Promise.resolve()).then(async () => {
    const cur = await readDmLog(playerId, charId);
    const seen = new Set(cur.map(msgKey));
    let added = 0;
    for (const m of msgs) {
      if (!m || (m.role !== "user" && m.role !== "model") || typeof m.at !== "number") continue;
      const k = msgKey(m);
      if (seen.has(k)) continue;
      seen.add(k);
      cur.push({ id: k, role: m.role, content: String(m.content ?? "").slice(0, 4000), at: m.at, ...(m.image ? { image: m.image.slice(0, 300) } : {}), ...(m.imageNote ? { imageNote: m.imageNote.slice(0, 300) } : {}), ...(m.noReply ? { noReply: true } : {}) });
      added++;
    }
    if (!added) return 0;
    cur.sort((a, b) => a.at - b.at);
    const out = cur.slice(-MAX);
    const f = file(playerId, charId);
    await mkdir(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, JSON.stringify({ messages: out }));
    await rename(tmp, f);
    return added;
  });
  locks.set(key, run.catch(() => {}));
  return run;
}

/** 받은 편지함 항목 하나를 화면에 붙는 메시지들로 (브라우저 pullInbox와 같은 규칙과 같은 id) */
export function inboxToMessages(item: { id: string; text: string; at: number; image?: string; storyImage?: string; ignored?: boolean }): LogMsg[] {
  if (item.ignored) return [];
  const out: LogMsg[] = [];
  if (item.storyImage) out.push({ id: `${item.id}:story`, role: "model", content: "내 스토리에 답장함", image: item.storyImage, at: item.at - 1 });
  const bubbles = item.text.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
  bubbles.forEach((b, i) => out.push({ id: `${item.id}:${i}`, role: "model", content: b, at: item.at + i }));
  if (item.image) out.push({ id: `${item.id}:img`, role: "model", content: "", image: item.image, at: item.at + bubbles.length });
  return out;
}
