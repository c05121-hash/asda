// 로그인 전까지 대화 기록은 브라우저(localStorage)에 저장한다.
export type ChatMeta = { id: string; name: string; imageUrl?: string | null; last: string; updatedAt: number };

export const chatKey = (id: string) => `darak:chat:${id}`;
const INDEX = "darak:chats";

export function readIndex(): ChatMeta[] {
  try {
    const list = JSON.parse(localStorage.getItem(INDEX) ?? "[]") as ChatMeta[];
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function touchIndex(meta: ChatMeta) {
  const rest = readIndex().filter((m) => m.id !== meta.id);
  localStorage.setItem(INDEX, JSON.stringify([meta, ...rest]));
}

export function removeFromIndex(id: string) {
  localStorage.setItem(INDEX, JSON.stringify(readIndex().filter((m) => m.id !== id)));
  localStorage.removeItem(chatKey(id));
}
