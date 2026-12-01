import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { ThinkingLevel, Type } from "@google/genai";
import { saveAvatar } from "./avatar";
import { normalizeImage } from "./face";
import { getGemini, getModel } from "./gemini";
import { generateImage } from "./imageQueue";
import { emitPlayer } from "./live";

// 익명 오픈채팅: 주제별 방에 낯선 사람들(게임 캐릭터와 별개로 새로 만든 사람들)이 있고, 내가 익명으로 들어가 이야기한다.
// 방 목록과 멤버는 서버에 한 번 만들어 모두가 같이 보고, 대화는 플레이어마다 따로 둔다.
// 한 방 인원은 나를 포함해 10명 이하 (멤버 3~9명은 랜덤).

const DIR = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "openchat");
const ROOMS = path.join(DIR, "rooms.json");
const h = (s: string) => parseInt(createHash("md5").update(s).digest("hex").slice(0, 8), 16);

export type OcMember = { id: string; nick: string; gender: "남" | "여"; age: number; personality: string; speech: string; avatar: string | null; avatarIdea: string };
export type OcRoom = { id: string; title: string; topic: string; emoji: string; members: OcMember[]; createdBy?: string; createdAt?: number };
export type OcMessage = { id: string; by: string; text: string; at: number };
export type OcLog = { nick: string; joinedAt: number; messages: OcMessage[]; /** 1:1 채팅으로 넘어간 멤버 → 게임 캐릭터 ID */ links?: Record<string, string> };

async function readJson<T>(f: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(f, "utf8")) as T;
  } catch {
    return null;
  }
}
async function writeJson(f: string, data: unknown) {
  await mkdir(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(data));
  await rename(tmp, f);
}

/* ───────── 방 만들기 ───────── */

// 처음 목록은 3개 (나머지는 사용자가 방 만들기로 늘린다)
const TOPICS = [
  { title: "20대 아무말 수다방", topic: "20대들의 일상 아무 얘기", emoji: "💬" },
  { title: "연애 고민 상담소", topic: "썸·연애·이별 고민 나누기", emoji: "💘" },
  { title: "서울 맛집 공유", topic: "서울 맛집·카페 추천", emoji: "🍜" },
];
/** 방 만들기 화면의 추천 주제 */
export const MORE_TOPICS = [
  { title: "오운완 헬스 인증", topic: "운동·식단·헬스장 이야기", emoji: "🏋️" },
  { title: "퇴근하고 싶은 직장인", topic: "회사 생활 푸념과 퇴근 후 일상", emoji: "🧑‍💻" },
  { title: "밤샘 게임 파티", topic: "롤·배그·모바일 게임 이야기", emoji: "🎮" },
];

let roomsPromise: Promise<OcRoom[]> | null = null;
/** 방 목록 (없으면 한 번 만든다) */
export function getRooms(): Promise<OcRoom[]> {
  roomsPromise ??= (async () => {
    const saved = await readJson<OcRoom[]>(ROOMS);
    if (saved?.length) {
      // 기본 방은 3개만 (예전에 만든 기본 방이 더 있으면 줄이고, 사용자가 만든 방은 그대로)
      const defaults = saved.filter((r) => !r.createdBy).slice(0, TOPICS.length);
      // 기본 방이 모자라면(예전 목록) 빠진 주제로 채운다
      const missing = TOPICS.filter((t) => !defaults.some((d) => d.title === t.title)).slice(0, TOPICS.length - defaults.length);
      const added = await Promise.all(missing.map((t, i) => makeRoom(t, defaults.length + i)));
      if (added.length) avatarsInBackground(added);
      const mine = saved.filter((r) => r.createdBy);
      const list = [...defaults, ...added, ...mine];
      if (list.length !== saved.length) await writeJson(ROOMS, list);
      return list;
    }
    const rooms = await Promise.all(TOPICS.map((t, i) => makeRoom(t, i)));
    await writeJson(ROOMS, rooms);
    avatarsInBackground(rooms);
    return rooms;
  })().catch((err) => {
    roomsPromise = null;
    throw err;
  });
  return roomsPromise;
}

/** 방 만들기: 제목·주제를 정하면 새 멤버(랜덤 인원, 나 포함 10명 이하)가 채워진다 */
export async function createRoom(playerId: string, title: string, topic: string): Promise<OcRoom> {
  const rooms = await getRooms();
  const emoji = ["💬", "✨", "🎧", "☕", "🌙", "🍀", "📚", "🎬", "🐶", "🎨"][h(title) % 10];
  const room = { ...(await makeRoom({ title, topic, emoji }, rooms.length)), createdBy: playerId, createdAt: Date.now() };
  rooms.unshift(room);
  await writeJson(ROOMS, rooms);
  avatarsInBackground([room]);
  return room;
}

async function makeRoom(t: { title: string; topic: string; emoji: string }, i: number): Promise<OcRoom> {
  const count = 3 + (h(`${t.title}:${Date.now()}:${i}`) % 7); // 3~9명 (나 포함 10명 이하)
  const res = await getGemini().models.generateContent({
    model: getModel(),
    contents: `카카오톡 익명 오픈채팅방 "${t.title}"(주제: ${t.topic})에 있는 서로 다른 사람 ${count}명을 만들어라. 모두 실존 인물이 아닌 가상의 성인(20~34세)이고 성별은 섞여 있다(무작위).
각자: 익명 닉네임(오픈채팅에서 흔한 느낌: 단어·짧은 문장·이모지 섞인 것 등, 실명 금지), 성별(남/여), 나이, 성격 한 줄, 말투 한 줄(반말·존댓말·초성체·이모티콘 사용 정도 등 사람마다 다르게), 프로필 사진으로 쓸 만한 것(얼굴 없는: 반려동물, 풍경, 음식, 캐릭터 인형, 뒷모습, 손 등) 한 줄(영어).`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          members: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: { nick: { type: Type.STRING }, gender: { type: Type.STRING, enum: ["남", "여"] }, age: { type: Type.INTEGER }, personality: { type: Type.STRING }, speech: { type: Type.STRING }, avatarIdea: { type: Type.STRING } },
              required: ["nick", "gender", "age", "personality", "speech", "avatarIdea"],
            },
          },
        },
        required: ["members"],
      },
      temperature: 1,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });
  const d = JSON.parse(res.text ?? "{}") as { members?: Omit<OcMember, "id" | "avatar">[] };
  const members = (d.members ?? []).slice(0, 9).map((m) => ({
    id: randomUUID().slice(0, 8),
    nick: String(m.nick).slice(0, 20),
    gender: m.gender === "남" ? ("남" as const) : ("여" as const),
    age: Math.max(20, Math.min(34, Number(m.age) || 25)),
    personality: String(m.personality).slice(0, 80),
    speech: String(m.speech).slice(0, 80),
    avatarIdea: String(m.avatarIdea).slice(0, 120),
    avatar: null,
  }));
  return { id: randomUUID().slice(0, 8), title: t.title, topic: t.topic, emoji: t.emoji, members };
}

/** 프로필 사진: 얼굴 없는 오픈채팅 프사를 싼 모델로 하나씩 만든다 (방은 바로 쓰고 사진은 뒤에 채워진다) */
function avatarsInBackground(rooms: OcRoom[]) {
  (async () => {
    for (const room of rooms) {
      for (const m of room.members) {
        if (m.avatar) continue;
        try {
          const r = await generateImage([{ text: `Square smartphone photo used as a casual Korean messenger profile picture: ${m.avatarIdea}. No human face, no text, no logos, natural phone photo look.` }], "1:1", { tier: "bulk" });
          const img = await normalizeImage(r.bytes, 256);
          if (img) m.avatar = await saveAvatar(img);
          await writeJson(ROOMS, rooms);
        } catch (err) {
          console.warn("[오픈채팅] 프사 실패", m.nick, err instanceof Error ? err.message : err);
        }
      }
    }
  })();
}

/* ───────── 대화 ───────── */

const logFile = (playerId: string, roomId: string) => path.join(DIR, "logs", playerId, `${roomId}.json`);
const NICK_A = ["졸린", "배고픈", "퇴근한", "산책하는", "심심한", "새벽의", "말랑한", "조용한", "웃는", "출근한"];
const NICK_B = ["감자", "고양이", "라떼", "판다", "곰돌이", "토끼", "우동", "펭귄", "모찌", "여우"];

export async function getLog(playerId: string, roomId: string): Promise<OcLog | null> {
  return readJson<OcLog>(logFile(playerId, roomId));
}

const persona = (m: OcMember) => `${m.nick}(${m.gender}, ${m.age}세) — 성격: ${m.personality} / 말투: ${m.speech}`;
const STYLE = "실제 카톡 오픈채팅처럼: 한 줄은 짧게(보통 2~25자), 사람마다 말투가 확실히 다름, ㅋㅋ·ㅠ·초성체·이모티콘은 그 사람 말투대로만, 상담사·AI 말투 금지, 설명조 금지, 아무도 사용자를 실명이나 '사용자'로 부르지 않음. 서로 반응하고 딴소리도 함. text에는 말 내용만 (앞에 닉네임 붙이지 말 것). 첫인사도 '안녕하세요! 반가워요~' 같은 정형문 말고 그 사람 말투로.";

/** 멤버들이 하는 다음 대화 몇 줄 (사용자 말에 답하거나, 저희끼리 떠들거나) */
async function nextLines(room: OcRoom, log: OcLog, mode: "reply" | "chatter" | "welcome"): Promise<{ who: OcMember; text: string }[]> {
  const recent = log.messages.slice(-20).map((m) => `${m.by === "me" ? log.nick : (room.members.find((x) => x.id === m.by)?.nick ?? "?")}: ${m.text}`).join("\n");
  const want = mode === "reply" ? "방금 말한 사람에게 1~3명이 자연스럽게 반응한다 (모두가 답하지 않는다)" : mode === "welcome" ? `${log.nick}님이 방금 입장했다. 1~2명이 가볍게 반기거나, 아무도 신경 안 쓰고 원래 얘기를 이어 간다` : "방의 주제나 하던 얘기로 2~4줄 서로 떠든다";
  const res = await getGemini().models.generateContent({
    model: getModel(),
    contents: `오픈채팅방 "${room.title}" (주제: ${room.topic}). 멤버:\n${room.members.map((m, i) => `${i + 1}. ${persona(m)}`).join("\n")}\n\n최근 대화:\n${recent || "(아직 없음)"}\n\n${want}. ${STYLE}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: { type: Type.OBJECT, properties: { lines: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { n: { type: Type.INTEGER }, text: { type: Type.STRING } }, required: ["n", "text"] } } }, required: ["lines"] },
      temperature: 1,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      abortSignal: AbortSignal.timeout(45_000),
    },
  });
  const d = JSON.parse(res.text ?? "{}") as { lines?: { n: number; text: string }[] };
  return (d.lines ?? [])
    .flatMap((l) => {
      let who = room.members[(Number(l.n) || 1) - 1];
      let text = (l.text ?? "").trim();
      // 모델이 "닉네임: 말"처럼 이름을 붙이면 떼어 내고, 그 이름의 멤버가 말한 것으로 본다
      const m = text.match(/^([^:：\n]{1,24}?)\s*[:：]\s*([\s\S]+)$/);
      if (m) {
        const named = room.members.find((x) => x.nick === m[1].trim());
        if (named) {
          who = named;
          text = m[2].trim();
        }
      }
      return who && text ? [{ who, text: text.slice(0, 200) }] : [];
    })
    .slice(0, 4);
}

const busy = new Set<string>();
/** 멤버들이 말하는 중에 내가 또 말했으면, 끝나고 바로 그 말에 반응한다 */
const again = new Set<string>();
/** 멤버들의 말을 몇 초 간격으로 차례로 넣는다 (넣을 때마다 실시간으로 화면에 알린다) */
function deliverLines(playerId: string, room: OcRoom, mode: "reply" | "chatter" | "welcome") {
  const key = `${playerId}:${room.id}`;
  if (busy.has(key)) {
    if (mode === "reply") again.add(key);
    return;
  }
  busy.add(key);
  (async () => {
    const log = await getLog(playerId, room.id);
    if (!log) return;
    const lines = await nextLines(room, log, mode);
    let wait = mode === "reply" ? 1500 + Math.random() * 4000 : 2000;
    for (const l of lines) {
      await new Promise((r) => setTimeout(r, wait));
      const cur = (await getLog(playerId, room.id)) ?? log;
      cur.messages.push({ id: randomUUID().slice(0, 8), by: l.who.id, text: l.text, at: Date.now() });
      cur.messages = cur.messages.slice(-200);
      await writeJson(logFile(playerId, room.id), cur);
      emitPlayer(playerId);
      wait = 1200 + Math.min(6000, l.text.length * 150) + Math.random() * 3000;
    }
  })()
    .catch((err) => console.error("[오픈채팅] 대화 실패", err instanceof Error ? err.message : err))
    .finally(() => {
      busy.delete(key);
      if (again.delete(key)) deliverLines(playerId, room, "reply");
    });
}

/** 방에 들어간다 (처음이면 익명 닉네임을 정하고, 지난 대화 몇 줄을 깔아 둔다) */
export async function joinRoom(playerId: string, roomId: string): Promise<{ room: OcRoom; log: OcLog } | null> {
  const room = (await getRooms()).find((r) => r.id === roomId);
  if (!room) return null;
  let log = await getLog(playerId, roomId);
  if (!log) {
    const nick = `${NICK_A[h(`${playerId}:${roomId}:a`) % NICK_A.length]} ${NICK_B[h(`${playerId}:${roomId}:b`) % NICK_B.length]}`;
    log = { nick, joinedAt: Date.now(), messages: [] };
    // 들어가기 전부터 하던 얘기
    try {
      const pre = await nextLines(room, log, "chatter");
      const start = Date.now() - pre.length * 90_000;
      log.messages = pre.map((l, i) => ({ id: randomUUID().slice(0, 8), by: l.who.id, text: l.text, at: start + i * 60_000 }));
    } catch {}
    await writeJson(logFile(playerId, roomId), log);
    deliverLines(playerId, room, "welcome");
  } else if (Date.now() - (log.messages.at(-1)?.at ?? 0) > 10 * 60_000) {
    // 오랜만에 들어오면 그사이 떠든 얘기가 조금 이어진다
    deliverLines(playerId, room, "chatter");
  }
  return { room, log };
}

/** 내가 말한다 → 멤버 몇 명이 몇 초 뒤 차례로 반응 */
export async function sayInRoom(playerId: string, roomId: string, text: string): Promise<OcLog | null> {
  const room = (await getRooms()).find((r) => r.id === roomId);
  const log = await getLog(playerId, roomId);
  if (!room || !log) return null;
  log.messages.push({ id: randomUUID().slice(0, 8), by: "me", text, at: Date.now() });
  log.messages = log.messages.slice(-200);
  await writeJson(logFile(playerId, roomId), log);
  deliverLines(playerId, room, "reply");
  return log;
}

/**
 * 1:1 채팅: 오픈채팅 멤버를 게임 속 사람(캐릭터)으로 옮겨 DM을 할 수 있게 한다.
 * 처음엔 '오픈채팅에서 만난 사이'(만난 적 있음)라 DM에서 인스타 맞팔을 신청하면 받아 준다.
 */
export async function dmMember(playerId: string, roomId: string, memberId: string): Promise<string | null> {
  const room = (await getRooms()).find((r) => r.id === roomId);
  const member = room?.members.find((m) => m.id === memberId);
  const log = await getLog(playerId, roomId);
  if (!room || !member || !log) return null;
  const linked = log.links?.[memberId];
  if (linked) return linked;
  const { generateHeroineSetup } = await import("./encounter");
  const { createCharacter } = await import("./store");
  const { updatePlayer } = await import("./player");
  const recent = log.messages.filter((m) => m.by === member.id).slice(-5).map((m) => m.text).join(" / ");
  const { appearance: _a, ...setup } = await generateHeroineSetup(
    {
      concept: `오픈채팅방 "${room.title}"에서 '${member.nick}'라는 닉네임으로 대화하던 ${member.age}세 ${member.gender === "남" ? "남자" : "여자"}. 성격: ${member.personality}. 말투: ${member.speech}. 오픈채팅에서 한 말: ${recent || "(없음)"}. 상대가 1:1 채팅을 걸어와서 처음으로 개인 대화를 한다. 첫 인사(greeting)는 1:1 채팅을 받은 사람이 할 법한 짧은 한마디.`,
      gender: member.gender === "남" ? "남성" : "여성",
      strict: true,
    },
    "",
  );
  void _a;
  const c = await createCharacter(
    { ...setup, name: member.nick, imageUrl: member.avatar, imageStyle: "realistic", visibility: "private", isAdult: false, gender: member.gender === "남" ? "남성" : "여성", age: member.age },
    playerId,
    { origin: "crowd" },
  );
  await updatePlayer(playerId, (s) => {
    s.follows[c.id] = { status: "met", since: Date.now(), met: true };
    s.affinity[c.id] = Math.max(s.affinity[c.id] ?? 0, 22);
    s.memories[c.id] = `오픈채팅 "${room.title}"에서 익명으로 이야기하다가 1:1 채팅으로 넘어온 사이. 아직 인스타 맞팔은 안 함.`;
  });
  const cur = (await getLog(playerId, roomId)) ?? log;
  cur.links = { ...cur.links, [memberId]: c.id };
  await writeJson(logFile(playerId, roomId), cur);
  return c.id;
}

/** 방에 들어갔는지 (대화 기록이 있으면 참가 중) */
export async function joinedRooms(playerId: string, ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const id of ids) if (await getLog(playerId, id)) out.add(id);
  return out;
}
