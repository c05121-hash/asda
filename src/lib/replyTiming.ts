import "server-only";
import type { Character } from "./characters";
import { activityAt, kstNow, type Slot } from "./outfit";
import type { DmTurn, PlayerState, ReplyPlan } from "./player";

// DM 답장 텀: 사람은 메시지가 오자마자 답하지 않는다.
// 지금 하는 일(자는 중·일하는 중·운동 중·집에서 쉬는 중), 사이(연인·호감도·모르는 사람),
// 방금까지 주고받던 대화인지에 따라 읽는 시각과 답하는 시각을 정한다.

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;

/** 일·수업 중이라 폰을 잘 못 보는 활동 */
const BUSY_KEYS = new Set(["lecture", "library", "studio", "office", "publisher", "cafeWork", "gymPt", "gymCounter"]);
const SLOT_END: Record<Slot, number> = { late: 5, dawn: 8, morning: 12, afternoon: 17, evening: 21, night: 24 };
const NEXT_SLOT: Record<Slot, Slot> = { late: "dawn", dawn: "morning", morning: "afternoon", afternoon: "evening", evening: "night", night: "late" };

/** 자는 중이면 깰 때까지 남은 시간 (자는 시간대가 이어지면 그 끝까지) */
function untilAwake(c: Character, date: string, slot: Slot, hourNow: number): number {
  let ms = 0;
  let h = hourNow;
  let s = slot;
  for (let i = 0; i < 4; i++) {
    ms += Math.max(0, SLOT_END[s] - h) * HOUR;
    h = SLOT_END[s] % 24;
    s = NEXT_SLOT[s];
    if (activityAt(c, date, s).key !== "sleep") break;
  }
  return ms;
}

/** 마지막 상대 답장 뒤로 내가 보낸(아직 답 못 받은) 메시지 */
export function unanswered(history: DmTurn[]): DmTurn[] {
  const i = history.findLastIndex((m) => m.role === "model");
  return history.slice(i + 1).filter((m) => m.role === "user");
}

/**
 * 읽은 뒤 답장까지 걸리는 시간: 안 읽은 메시지 수만큼 읽고(글이 길수록 오래), 답장을 쳐서 보내는 시간.
 * 화면을 보고 있든 말든 이 시간이 지나면 답장이 온다.
 */
export function replyGap(n: number, history: DmTurn[]): number {
  const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
  const msgs = unanswered(history).slice(-Math.max(1, n));
  const count = Math.max(1, n, msgs.length);
  let ms = 0;
  for (let i = 0; i < count; i++) {
    const len = msgs[i]?.content.length ?? 15;
    ms += between(4, 12) * SEC + Math.min(20, len * 0.12) * SEC; // 하나씩 읽기
  }
  ms += between(6, 20) * SEC; // 답장 쓰기
  return Math.round(Math.min(4 * MIN, ms));
}

export function planReply(c: Character, s: PlayerState, history: DmTurn[] = [], now = Date.now()): ReplyPlan {
  const r = Math.random;
  const between = (lo: number, hi: number) => lo + r() * (hi - lo);
  const k = kstNow(new Date(now));
  const act = activityAt(c, k.date, k.slot);
  const aff = s.affinity[c.id] ?? 0;
  const partner = s.partners.includes(c.id);
  const status = s.follows[c.id]?.status;
  const stranger = status !== "mutual" && status !== "request_in";
  // 상대가 몇 분 안에 답장을 보냈으면 지금 대화 중이다: 금방 읽고 금방 답한다 (가끔은 딴 일 하느라 끊긴다)
  const active = now - (s.lastChat[c.id] ?? 0) < 5 * MIN && !stranger;

  let reply: number;
  let reason: string;
  if (active && r() < (partner || aff >= 50 ? 0.92 : 0.8)) {
    reply = between(4, aff >= 50 ? 35 : 60) * SEC;
    reason = "대화 중";
  } else if (act.key === "sleep") {
    // 연인은 가끔 깨어 있어서 답한다
    if (partner && r() < 0.15) {
      reply = between(1, 10) * MIN;
      reason = "자려다 봄";
    } else {
      reply = untilAwake(c, k.date, k.slot, k.hour + k.minute / 60) + between(5, 50) * MIN;
      reason = "자는 중";
    }
  } else {
    if (BUSY_KEYS.has(act.key) || act.mode === "work") {
      reply = between(8, 60) * MIN;
      reason = `${act.ko}`;
    } else if (act.mode === "workout") {
      reply = between(10, 50) * MIN;
      reason = `${act.ko}`;
    } else if (act.key === "friends" || act.key === "band") {
      reply = between(5, 45) * MIN;
      reason = `${act.ko}`;
    } else if (act.mode === "out") {
      reply = between(1, 15) * MIN;
      reason = `${act.ko}`;
    } else {
      reply = between(0.3, 8) * MIN;
      reason = `${act.ko}`;
    }
    // 사이가 가까울수록 빨리, 모르는 사람이면 한참 뒤에
    const m = partner ? 0.4 : aff >= 70 ? 0.5 : aff >= 40 ? 0.8 : aff >= 20 ? 1.2 : 2;
    reply *= m * (stranger ? 2.5 : 1);
    // 마침 폰을 보고 있었으면 바로 확인한다
    if (r() < (partner ? 0.35 : aff >= 50 ? 0.2 : stranger ? 0.02 : 0.08)) {
      reply = between(10, 90) * SEC;
      reason += " (마침 폰 봄)";
    }
  }
  // 위에서 정한 시간은 '폰을 확인하기까지(읽음)'. 답장은 읽은 뒤 메시지 수만큼 읽고 쓰는 시간이 더 지나서 온다
  // DM_REPLY_SPEED: 시험할 때만 쓰는 배속 (0.01이면 100배 빨리). 운영에서는 두지 않는다
  const speed = Math.max(0.001, Math.min(1, Number(process.env.DM_REPLY_SPEED) || 1));
  // 읽는 시간은 짧게 캡: 자는 중이어도 최대 20분, 그 밖에는 최대 3분 (몇 시간씩 기다리면 채팅이 죽은 것처럼 보인다)
  const readCap = reason === "자는 중" ? 20 * MIN : 3 * MIN;
  const read = reason === "대화 중" ? between(1, 3) * SEC : Math.min(readCap, Math.max(2 * SEC, Math.round(reply * speed)));
  const readAt = now + Math.round(read);
  return { at: now, readAt, replyAt: readAt + replyGap(unanswered(history).length, history), reason };
}
