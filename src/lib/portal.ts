import "server-only";
import { randomUUID } from "node:crypto";
import { ThinkingLevel, Type } from "@google/genai";
import { getGemini, getModel } from "./gemini";

// 게임 속 검색 포털 "누리". 결과는 모두 가상의 업체·상품이고 돈은 게임 머니(만 원)다.
export type PortalCategory = "travel" | "stay" | "donate" | "job" | "invest" | "info";
export type PortalItem = {
  id: string;
  category: PortalCategory;
  title: string;
  provider: string;
  description: string;
  /** travel/stay: 가격, job: 월급, invest: 최소 금액, donate: 권장 금액 (모두 만 원) */
  price: number;
  place: string;
  /** job: 요구 수준 0~100 */
  tier: number;
  /** invest: 위험도 1~5 */
  risk: number;
};

export const CATEGORY_LABEL: Record<PortalCategory, string> = {
  travel: "여행",
  stay: "숙박",
  donate: "기부",
  job: "채용",
  invest: "투자",
  info: "정보",
};

const schema = {
  type: Type.OBJECT,
  properties: {
    results: {
      type: Type.ARRAY,
      minItems: "4",
      maxItems: "6",
      items: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING, enum: ["travel", "stay", "donate", "job", "invest", "info"] },
          title: { type: Type.STRING },
          provider: { type: Type.STRING },
          description: { type: Type.STRING },
          price: { type: Type.INTEGER },
          place: { type: Type.STRING },
          tier: { type: Type.INTEGER },
          risk: { type: Type.INTEGER },
        },
        required: ["category", "title", "provider", "description", "price", "place", "tier", "risk"],
      },
    },
  },
  required: ["results"],
};

// 플레이어마다 마지막 검색 결과를 서버에 둔다 (가격을 브라우저가 바꾸지 못하게)
const last = new Map<string, Map<string, PortalItem>>();

export function findItem(playerId: string, id: string) {
  return last.get(playerId)?.get(id) ?? null;
}

// 같은 검색어는 잠깐 동안 다시 만들지 않는다 (검색이 몇 초씩 걸려서). 키: 검색어 + 플레이어 프로필
const CACHE_MS = 30 * 60_000;
const cache = new Map<string, { at: number; items: Omit<PortalItem, "id">[] }>();

export async function portalSearch(playerId: string, query: string, profile: string): Promise<PortalItem[]> {
  const key = `${query.replace(/\s+/g, " ").trim().toLowerCase()}\n${profile}`;
  const hit = cache.get(key);
  const raw = hit && Date.now() - hit.at < CACHE_MS ? hit.items : await generate(query, profile);
  if (!hit || raw !== hit.items) {
    cache.set(key, { at: Date.now(), items: raw });
    if (cache.size > 200) cache.delete(cache.keys().next().value!);
  }
  // 결과 ID는 검색할 때마다 새로 (예약·투자는 이 플레이어의 마지막 결과에서만 찾는다)
  const items = raw.map((r) => ({ ...r, id: randomUUID().slice(0, 8) }));
  last.set(playerId, new Map(items.map((i) => [i.id, i])));
  return items;
}

async function generate(query: string, profile: string): Promise<Omit<PortalItem, "id">[]> {
  const prompt = `한국 배경 인생 시뮬레이션 게임 속 검색 포털입니다. 플레이어가 "${query}"를 검색했습니다.
검색어에 맞는 결과 4~6개를 만드세요. 결과는 모두 게임 속 가상의 업체·상품·기관입니다 (실존 브랜드·회사·단체 이름 금지, 그럴듯한 가상 이름 사용).
category:
- travel: 항공권·패키지 여행 (price = 1인 총액, 만 원 단위 정수, 현실적인 시세)
- stay: 호텔·펜션·게스트하우스 1박 (price = 1박, 만 원)
- donate: 기부처 (price = 권장 기부액, 만 원)
- job: 채용 공고 (price = 세전 월급 만 원, tier = 요구 수준 0~100: 알바 25, 중소기업 45, 중견 55, 대기업 72, 전문직·외국계 85, 최상위 95)
- invest: 투자 상품 (주식·코인·채권·펀드·부동산 조각투자 등. price = 최소 투자금 만 원, risk = 1(안전)~5(매우 위험))
- info: 그 밖의 정보 (price 0)
해당 없는 숫자는 0. place는 지역/위치. description은 한 문장 한국어로 짧게.
[플레이어]\n${profile}`;
  const config = { responseMimeType: "application/json", responseSchema: schema, temperature: 0.9, maxOutputTokens: 2048 };
  const ask = (extra: object) => getGemini().models.generateContent({ model: getModel(), contents: prompt, config: { ...config, ...extra } });
  // 단순한 목록 생성이라 생각(thinking)을 최소로: 기본값이면 몇 배 오래 걸린다.
  // 생각 단계를 지원하지 않는 모델(GEMINI_MODEL로 바꾼 경우)이면 설정 없이 다시 묻는다.
  const res = await ask({ thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } }).catch((err) => {
    if ((err as { status?: number }).status === 400) return ask({});
    throw err;
  });
  const d = JSON.parse(res.text ?? "{}");
  const items: Omit<PortalItem, "id">[] = (d.results ?? []).map((r: Partial<PortalItem>) => ({
    category: (r.category ?? "info") as PortalCategory,
    title: String(r.title ?? "").slice(0, 80),
    provider: String(r.provider ?? "").slice(0, 40),
    description: String(r.description ?? "").slice(0, 300),
    price: Math.max(0, Math.min(10_000_000, Math.round(Number(r.price) || 0))),
    place: String(r.place ?? "").slice(0, 40),
    tier: Math.max(0, Math.min(100, Math.round(Number(r.tier) || 0))),
    risk: Math.max(1, Math.min(5, Math.round(Number(r.risk) || 1))),
  }));
  if (!items.length) throw new Error("EMPTY_RESULTS");
  return items;
}
