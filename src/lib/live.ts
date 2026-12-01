import "server-only";
import { EventEmitter } from "node:events";

// 실시간 알림: 플레이어 상태가 저장될 때마다 그 플레이어의 열린 화면(SSE 연결)에 바로 신호를 보낸다.
// 개발 서버의 HMR에도 하나만 있도록 globalThis에 둔다.
const g = globalThis as unknown as { __darakLive?: EventEmitter };
const bus = (g.__darakLive ??= (() => {
  const e = new EventEmitter();
  e.setMaxListeners(0);
  return e;
})());

/** 이 플레이어의 상태가 바뀌었다 */
export function emitPlayer(playerId: string) {
  bus.emit(`p:${playerId}`);
}

/** 이 플레이어의 변경 신호를 받는다. 돌려준 함수로 구독을 끊는다 */
export function onPlayer(playerId: string, fn: () => void): () => void {
  bus.on(`p:${playerId}`, fn);
  return () => bus.off(`p:${playerId}`, fn);
}
