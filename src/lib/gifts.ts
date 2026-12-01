// 선물과 데이트 약속에 쓰는 목록 (화면과 서버가 같이 쓴다). 가격은 만 원.

export const GIFTS = [
  { id: "coffee", name: "커피 기프티콘", price: 0.5 },
  { id: "dessert", name: "디저트 세트", price: 3 },
  { id: "flower", name: "꽃다발", price: 5 },
  { id: "lip", name: "립 틴트", price: 3 },
  { id: "perfume", name: "향수", price: 15 },
  { id: "necklace", name: "목걸이", price: 30 },
  { id: "wallet", name: "명품 지갑", price: 80 },
  { id: "bag", name: "명품 가방", price: 300 },
] as const;

export const DATE_PLACES = ["카페", "맛집", "영화", "전시회", "한강 산책", "술집", "놀이공원", "드라이브"] as const;
export const DATE_DAYS = [
  [1, "내일"],
  [2, "모레"],
  [3, "3일 뒤"],
  [7, "다음 주"],
] as const;

export type DatePlan = { id: string; charId: string; name?: string; date: string; place: string; status: "accepted" | "done" | "missed" };
