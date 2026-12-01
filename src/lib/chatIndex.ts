// 로그인 전까지 DM 기록은 브라우저(localStorage)에 저장한다.
export type DmMessage = { role: "user" | "model"; content: string; image?: string; at: number;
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
