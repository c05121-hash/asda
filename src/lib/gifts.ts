// 선물과 데이트 약속에 쓰는 목록 (화면과 서버가 같이 쓴다). 가격은 만 원.

export const GIFT_CATEGORIES = ["간식", "꽃", "뷰티", "패션", "명품", "경험"] as const;
export type GiftCategory = (typeof GIFT_CATEGORIES)[number];
export const GIFTS: readonly { id: string; name: string; price: number; emoji: string; category: GiftCategory; desc: string }[] = [
  { id: "coffee", name: "커피 기프티콘", price: 0.5, emoji: "☕", category: "간식", desc: "부담 없이 가볍게" },
  { id: "bubbletea", name: "버블티 기프티콘", price: 0.7, emoji: "🧋", category: "간식", desc: "달달한 거 좋아하면" },
  { id: "dessert", name: "디저트 세트", price: 3, emoji: "🍰", category: "간식", desc: "케이크·마카롱 세트" },
  { id: "chicken", name: "치킨 기프티콘", price: 2.5, emoji: "🍗", category: "간식", desc: "야식 메이트" },
  { id: "flower", name: "꽃다발", price: 5, emoji: "💐", category: "꽃", desc: "계절 꽃 한 다발" },
  { id: "rose", name: "장미 100송이", price: 25, emoji: "🌹", category: "꽃", desc: "진심이 담긴 큰 선물" },
  { id: "lip", name: "립 틴트", price: 3, emoji: "💄", category: "뷰티", desc: "요즘 잘나가는 컬러" },
  { id: "perfume", name: "향수", price: 15, emoji: "🧴", category: "뷰티", desc: "은은한 향" },
  { id: "handcream", name: "핸드크림 세트", price: 4, emoji: "🧼", category: "뷰티", desc: "센스 있는 소소한 선물" },
  { id: "scarf", name: "캐시미어 머플러", price: 12, emoji: "🧣", category: "패션", desc: "겨울엔 이거" },
  { id: "sneakers", name: "운동화", price: 15, emoji: "👟", category: "패션", desc: "데일리로 신기 좋은" },
  { id: "necklace", name: "목걸이", price: 30, emoji: "📿", category: "패션", desc: "의미 있는 날에" },
  { id: "wallet", name: "명품 지갑", price: 80, emoji: "👛", category: "명품", desc: "오래 쓰는 선물" },
  { id: "bag", name: "명품 가방", price: 300, emoji: "👜", category: "명품", desc: "아주 특별한 날에" },
  { id: "concert", name: "콘서트 티켓 2장", price: 30, emoji: "🎫", category: "경험", desc: "같이 가자는 뜻" },
  { id: "dinner", name: "호텔 디너 예약", price: 40, emoji: "🍽️", category: "경험", desc: "분위기 있는 저녁" },
];

export const DATE_PLACES = ["카페", "맛집", "영화", "전시회", "한강 산책", "술집", "놀이공원", "드라이브"] as const;
export const DATE_DAYS = [
  [1, "내일"],
  [2, "모레"],
  [3, "3일 뒤"],
  [7, "다음 주"],
] as const;

/** 19세 이상 확인을 켠 계정에만 보이는 데이트 장소 (서버도 확인) */
export const ADULT_DATE_PLACES = ["모텔"] as const;
export type DatePlan = { id: string; charId: string; name?: string; date: string; place: string; status: "accepted" | "done" | "missed"; /** 데이트 후 DM을 이미 보냈는지 (데이트마다 한 번) */ afterDm?: boolean };
