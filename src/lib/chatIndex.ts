// DM 기록: 브라우저(localStorage)에 두고, 서버(/api/dm/[id]/log)에도 같이 남긴다.
export type DmMessage = { role: "user" | "model"; content: string; image?: string; at: number;
  /** 메시지 고유 ID (서버 기록과 합칠 때 같은 메시지를 한 번만) */
  id?: string;
  /** 내가 보낸 사진의 내용 (상대가 보고 반응하도록) */
  imageNote?: string;
  /** 읽고 답하지 않음 (읽씹) */
  noReply?: boolean };

export const dmKey = (id: string) => `darak:dm:${id}`;

export function readDm(id: string): DmMessage[] {
  try {
    return JSON.parse(localStorage.getItem(dmKey(id)) ?? "[]");
  } catch {
    return [];
  }
}

export function writeDm(id: string, list: DmMessage[]) {
  localStorage.setItem(dmKey(id), JSON.stringify(list));
}

/** 메시지 키: id가 없던 예전 기록은 역할·시각·내용 앞부분 (서버와 같은 규칙) */
export const msgKey = (m: DmMessage) => m.id ?? `${m.role}:${m.at}:${m.content.slice(0, 24)}`;

/**
 * 상대가 먼저 말 걸기(nudge)를 해도 되는지: 내 메시지에 대한 답장 뒤에서 한 번만.
 * 상대가 먼저 보낸 메시지(선디엠·이별 통보 등, id가 ib-) 뒤나 이미 먼저 말을 건(nudge-) 뒤에는 하지 않는다.
 * 브라우저와 서버가 같은 규칙을 쓴다.
 */
export function canNudge(msgs: Pick<DmMessage, "role" | "id" | "at">[]): boolean {
  const lu = msgs.findLastIndex((m) => m.role === "user");
  if (lu < 0) return false;
  const tail = msgs.slice(lu + 1);
  if (!tail.length || tail.length > 4) return false;
  return tail.every((m) => m.role === "model" && !m.id?.startsWith("nudge-") && !m.id?.startsWith("ib-"));
}

/** 브라우저 기록과 서버 기록을 합친다 (같은 키는 한 번, 시각 순) */
export function mergeDm(a: DmMessage[], b: DmMessage[]): DmMessage[] {
  const map = new Map<string, DmMessage>();
  for (const m of [...a, ...b]) {
    const k = msgKey(m);
    const prev = map.get(k);
    map.set(k, prev ? { ...m, ...prev, noReply: prev.noReply || m.noReply } : m);
  }
  return [...map.values()].sort((x, y) => x.at - y.at);
}

export const newMsgId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

export function lastDm(id: string): DmMessage | null {
  const list = readDm(id);
  return list[list.length - 1] ?? null;
}

export function timeAgo(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "방금";
  if (m < 60) return `${m}분`;
  if (m < 60 * 24) return `${Math.round(m / 60)}시간`;
  return `${Math.round(m / 1440)}일`;
}
