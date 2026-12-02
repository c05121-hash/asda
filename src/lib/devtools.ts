import "server-only";
import type { Character } from "./characters";

/** 개발자 도구를 켤지: 개발 모드이거나 DEV_TOOLS=1 */
export function isDevTools() {
  return process.env.NODE_ENV !== "production" || process.env.DEV_TOOLS === "1";
}

/** 외형·기준 이미지를 고칠 수 있는지: 사용자 캐릭터는 만든 사람만, 기본 캐릭터는 개발자 도구에서만 */
export function canEditLook(c: Character, playerId: string | null | undefined) {
  if (c.creatorId === "system") return isDevTools();
  return Boolean(playerId) && c.creatorId === playerId;
}
