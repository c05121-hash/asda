// 게시물 댓글을 시간순으로 합치는 순수 함수 (서버·클라이언트 공용).
// 댓글은 맞팔인 사람만 단다: 캐릭터 게시물엔 그 캐릭터와 맞팔인 다른 캐릭터와 (맞팔이면) 나, 내 게시물엔 나와 맞팔인 캐릭터.

export type PostComment = { id: string; by: string; text: string; at: number };

/** 캐릭터들이 단 댓글(캐시)과 저장된 댓글(내가 단 것·받은 답글)을 합친다. 아직 달릴 시간이 안 된 댓글은 뺀다 */
export function mergeComments(generated: PostComment[], stored: PostComment[], now: number): PostComment[] {
  const ids = new Set(stored.map((c) => c.id));
  return [...generated.filter((c) => c.at <= now && !ids.has(c.id)), ...stored].sort((a, b) => a.at - b.at);
}
