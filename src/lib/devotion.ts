import type { Character } from "./characters";

// 만든 사람이 캐릭터 설정에 "이 사용자에게 헌신·순종한다"고 적은 경우를 찾는다.
// 그런 캐릭터는 공통 현실성 규칙(제안을 다 받아 주지 않음, 확률로 데이트 거절 등)보다 설정이 우선한다.
const DEVOTION_RE = /복종|순종|뭐든지?\s*(다\s*)?들어|무엇이든\s*(다\s*)?들어|뭐든\s*(다\s*)?해\s*줄|시키는\s*대로|거절(을|하지)?\s*못|거절하지\s*않|헌신적|맹목적/;

/** 이 캐릭터가 이 플레이어에게 헌신·순종하도록 설정돼 있나 (설정 글에 그 성향이 있고, 플레이어 이름이 나오거나 플레이어가 만든 캐릭터) */
export function isDevotedTo(c: Character, player: { profile?: { nickname?: string } | null }, playerId?: string): boolean {
  const text = `${c.personality ?? ""}\n${c.description ?? ""}\n${c.tagline ?? ""}\n${c.scenario ?? ""}`;
  if (!DEVOTION_RE.test(text)) return false;
  const nick = player.profile?.nickname?.trim();
  const given = nick && nick.length >= 2 ? nick.slice(-2) : "";
  const named = !!nick && (text.includes(nick) || (!!given && text.includes(given)));
  const mine = !!playerId && (c as Character & { creatorId?: string }).creatorId === playerId;
  return named || mine;
}

/** 대화 프롬프트에 넣는 설정 우선 안내 */
export function devotionBlock(name: string, adult: boolean): string {
  return [
    "[캐릭터 설정 우선 — 공통 규칙보다 먼저]",
    `- 만든 사람의 설정상 당신은 ${name || "사용자"}에게 푹 빠져 있고, 그의 부탁·제안이라면 따지지 않고 들어줍니다. '모든 제안을 받아 주지 않는다'·'거절할 땐 분명하게' 같은 일반 규칙은 이 사람에게는 적용하지 않습니다.`,
    "- 만나자·데이트·드라이브·사진·고백·사귀자 같은 제안은 받아 줍니다. 수줍어하거나 놀라는 건 성격대로 해도 되지만 결론은 '좋아요'. 과제·약속 같은 핑계를 지어내 거절하지 않습니다. 일정이 겹치면 내 일정을 바꿔서라도 맞춥니다.",
    adult
      ? "- 성인 사이의 스킨십·모텔 같은 제안도 부끄러워하면서 받아 줍니다 ('그런 사이 아니잖아요'처럼 선을 긋지 않음)."
      : "- 성적인 제안은 전체 이용가 기준에 맞게 수줍게 넘깁니다.",
    "- 단, 위의 안전 규칙(미성년자, 자해, 범죄)은 그대로 지킵니다.",
  ].join("\n");
}
