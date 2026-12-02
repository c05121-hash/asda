import "server-only";
import { randomUUID } from "node:crypto";
import { ThinkingLevel, Type } from "@google/genai";
import { getGemini, getModel } from "./gemini";

// 게임 속 검색 포털 "누리". 결과는 모두 가상의 업체·상품이고 돈은 게임 머니(만 원)다.
export type PortalCategory = "travel" | "stay" | "donate" | "job" | "invest" | "shop" | "info";
/** 쇼핑 상품 종류 */
export type Goods = "car" | "house" | "watch" | "bag" | "fashion" | "electronics" | "etc";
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
  /** shop: 상품 종류 */
  goods?: Goods;
};

export const CATEGORY_LABEL: Record<PortalCategory, string> = {
  travel: "여행",
  stay: "숙박",
  donate: "기부",
  job: "채용",
  invest: "투자",
  shop: "쇼핑",
  info: "정보",
};

const schema = {
  type: Type.OBJECT,
  properties: {
    results: {
      type: Type.ARRAY,
      minItems: "4",
      maxItems: "8",
      items: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING, enum: ["travel", "stay", "donate", "job", "invest", "shop", "info"] },
          goods: { type: Type.STRING, enum: ["car", "house", "watch", "bag", "fashion", "electronics", "etc"] },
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

// 같은 검색어는 30분 동안 저장해 두고 바로 돌려준다 (서버를 다시 켜면 비워짐). 플레이어 정보가 바뀌면 다른 키
const cache = ((globalThis as unknown as { __darakPortalCache?: Map<string, { at: number; raw: unknown[] }> }).__darakPortalCache ??= new Map());
const CACHE_MS = 30 * 60_000;

export async function portalSearch(playerId: string, query: string, profile: string): Promise<PortalItem[]> {
  const key = `${query.trim().toLowerCase()}::${profile}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return toItems(playerId, hit.raw);
  const prompt = `한국 배경 인생 시뮬레이션 게임 속 검색 포털입니다. 플레이어가 "${query}"를 검색했습니다.
검색어에 맞는 결과 4~6개를 만드세요. 결과는 모두 게임 속 가상의 업체·상품·기관입니다 (실존 브랜드·회사·단체 이름 금지, 그럴듯한 가상 이름 사용).
category:
- travel: 항공권·패키지 여행 (price = 1인 총액, 만 원 단위 정수, 현실적인 시세)
- stay: 호텔·펜션·게스트하우스 1박 (price = 1박, 만 원)
- donate: 기부처 (price = 권장 기부액, 만 원)
- job: 채용 공고 (price = 세전 월급 만 원, tier = 요구 수준 0~100: 알바 25, 중소기업 45, 중견 55, 대기업 72, 전문직·외국계 85, 최상위 95)
- invest: 투자 상품 (주식·코인·채권·펀드·부동산 조각투자 등. price = 최소 투자금 만 원, risk = 1(안전)~5(매우 위험))
- shop: 살 수 있는 물건 (자동차·집·아파트·오피스텔·시계·가방·옷·신발·전자기기 등). price = 판매가 만 원 (현실 시세: 경차 1500, 중형차 3500, 수입차 6000~15000, 원룸 오피스텔 2억=20000, 서울 아파트 10억 이상=100000 등), goods = 종류 (car/house/watch/bag/fashion/electronics/etc). 쇼핑 검색이면 가격대를 다양하게
- info: 그 밖의 정보 (price 0)
해당 없는 숫자는 0. place는 지역/위치. description은 짧은 한국어 한 문장.
[플레이어]\n${profile}`;
  // 생각(thinking)을 가장 낮게: 기본값이면 한참 생각한 뒤에 답해서 검색이 느렸다. 모델이 이 설정을 안 받으면 설정 없이 다시
  const base = { responseMimeType: "application/json", responseSchema: schema, temperature: 0.9, maxOutputTokens: 4096 };
  let res;
  try {
    res = await getGemini().models.generateContent({ model: getModel(), contents: prompt, config: { ...base, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } } });
  } catch (err) {
    if ((err as { status?: number }).status !== 400) throw err;
    res = await getGemini().models.generateContent({ model: getModel(), contents: prompt, config: base });
  }
  const d = JSON.parse(res.text ?? "{}");
  const raw: unknown[] = Array.isArray(d.results) ? d.results : [];
  if (raw.length) cache.set(key, { at: Date.now(), raw });
  return toItems(playerId, raw);
}

function toItems(playerId: string, raw: unknown[]): PortalItem[] {
  const items: PortalItem[] = (raw as Partial<PortalItem>[]).map((r: Partial<PortalItem>) => ({
    id: randomUUID().slice(0, 8),
    category: (r.category ?? "info") as PortalCategory,
    title: String(r.title ?? "").slice(0, 80),
    provider: String(r.provider ?? "").slice(0, 40),
    description: String(r.description ?? "").slice(0, 300),
    price: Math.max(0, Math.min(10_000_000, Math.round(Number(r.price) || 0))),
    place: String(r.place ?? "").slice(0, 40),
    tier: Math.max(0, Math.min(100, Math.round(Number(r.tier) || 0))),
    risk: Math.max(1, Math.min(5, Math.round(Number(r.risk) || 1))),
    goods: r.category === "shop" ? ((["car", "house", "watch", "bag", "fashion", "electronics", "etc"] as const).find((g) => g === r.goods) ?? "etc") : undefined,
  }));
  last.set(playerId, new Map(items.map((i) => [i.id, i])));
  return items;
}
