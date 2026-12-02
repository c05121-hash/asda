// 옷장 생성에 쓰는 아이템 원형. 색은 원형마다 정해 둔 후보 중에서 고른다.
// en의 {c}는 영어 색 이름으로 바뀐다. 브랜드·로고는 넣지 않는다.

import type { FashionStyle, Occasion, Season, WardrobeCategory } from "./lookTypes";

export type ItemTemplate = {
  c: WardrobeCategory;
  en: string;
  ko: string;
  colors: string[];
  mat: string;
  styles: FashionStyle[];
  /** 성별 제한 (없으면 공용) */
  g?: "F" | "M";
  /** 보온 0~3 */
  w: number;
  occ: Occasion[];
  tier: "low" | "mid" | "high";
  seasons?: Season[];
  minAge?: number;
  maxAge?: number;
  /** 이 직업군일 때만 (업무용) */
  job?: "office" | "gym" | "cafe";
};

export const COLOR_KO: Record<string, string> = {
  black: "검정",
  white: "흰색",
  "off-white": "오프화이트",
  cream: "크림",
  ivory: "아이보리",
  beige: "베이지",
  oatmeal: "오트밀",
  gray: "회색",
  "heather gray": "멜란지 그레이",
  charcoal: "차콜",
  navy: "네이비",
  "light blue": "하늘색",
  "washed blue": "워싱 블루",
  "light-wash": "연청",
  "mid-wash": "중청",
  "dark-wash": "진청",
  brown: "브라운",
  "dark brown": "다크 브라운",
  camel: "카멜",
  khaki: "카키",
  olive: "올리브",
  "forest green": "딥그린",
  burgundy: "버건디",
  "dusty pink": "인디 핑크",
  "baby pink": "연핑크",
  lavender: "라벤더",
  "butter yellow": "버터 옐로",
  "sky blue": "스카이 블루",
  silver: "실버",
  chestnut: "체스트넛",
  red: "빨강",
  "black-and-white": "블랙 앤 화이트",
  "gray-and-white": "그레이 앤 화이트",
  stripe: "스트라이프",
};

const WINTER: Season[] = ["fall", "winter"];
const ALL: Season[] = ["spring", "summer", "fall", "winter"];
const COOL: Season[] = ["spring", "fall", "winter"];

export const CATALOG: ItemTemplate[] = [
  /* ── 상의 ── */
  { c: "top", en: "{c} oversized hoodie", ko: "{c} 오버핏 후드티", colors: ["heather gray", "black", "navy", "cream", "charcoal"], mat: "cotton fleece", styles: ["스트릿", "캐주얼", "캠퍼스룩", "시티보이", "스포티"], w: 2, occ: ["campus", "casual", "home", "night"], tier: "low", seasons: COOL },
  { c: "top", en: "{c} crewneck sweatshirt with a small faded graphic (no lettering)", ko: "{c} 맨투맨", colors: ["heather gray", "navy", "cream", "forest green", "burgundy"], mat: "cotton fleece", styles: ["캠퍼스룩", "캐주얼", "빈티지", "아메카지", "시티보이"], w: 2, occ: ["campus", "casual"], tier: "low", seasons: COOL },
  { c: "top", en: "{c} chunky cable-knit sweater", ko: "{c} 꽈배기 니트", colors: ["cream", "oatmeal", "gray", "brown", "navy"], mat: "wool blend knit", styles: ["캐주얼", "미니멀", "캠퍼스룩", "클래식", "페미닌", "아메카지"], w: 3, occ: ["campus", "casual", "date"], tier: "mid", seasons: WINTER },
  { c: "top", en: "{c} soft cropped cardigan buttoned up", ko: "{c} 크롭 가디건", colors: ["baby pink", "cream", "lavender", "gray", "black"], mat: "mohair-blend knit", styles: ["걸리시", "페미닌", "Y2K", "캠퍼스룩"], g: "F", w: 2, occ: ["campus", "casual", "date"], tier: "low", seasons: COOL, maxAge: 32 },
  { c: "top", en: "{c} long-sleeve slim ribbed top", ko: "{c} 골지 긴팔 티", colors: ["white", "black", "gray", "dusty pink"], mat: "ribbed cotton", styles: ["미니멀", "페미닌", "걸리시", "모던", "Y2K"], g: "F", w: 1, occ: ["campus", "casual", "date"], tier: "low", seasons: ALL },
  { c: "top", en: "{c} oversized graphic t-shirt (abstract graphic, no lettering)", ko: "{c} 오버핏 그래픽 티", colors: ["black", "white", "gray"], mat: "heavy cotton jersey", styles: ["스트릿", "Y2K", "캐주얼", "시티보이"], w: 0, occ: ["casual", "campus", "home"], tier: "low", seasons: ALL, maxAge: 34 },
  { c: "top", en: "{c} plain long-sleeve t-shirt", ko: "{c} 무지 긴팔 티", colors: ["white", "black", "gray", "navy", "cream"], mat: "cotton jersey", styles: ["미니멀", "캐주얼", "모던", "시티보이", "클래식"], w: 1, occ: ["casual", "campus", "work", "home"], tier: "low", seasons: ALL },
  { c: "top", en: "{c} oxford button-down shirt worn loose", ko: "{c} 옥스퍼드 셔츠", colors: ["light blue", "white", "stripe"], mat: "cotton oxford", styles: ["시티보이", "아메카지", "캠퍼스룩", "클래식", "미니멀"], w: 1, occ: ["campus", "casual", "work", "date"], tier: "mid", seasons: ALL },
  { c: "top", en: "{c} half-zip fleece pullover", ko: "{c} 하프집업 플리스", colors: ["cream", "forest green", "charcoal", "brown"], mat: "polar fleece", styles: ["고프코어", "아메카지", "시티보이", "캐주얼"], w: 2, occ: ["casual", "campus", "travel"], tier: "mid", seasons: WINTER },
  { c: "top", en: "{c} striped long-sleeve tee", ko: "{c} 스트라이프 긴팔 티", colors: ["black-and-white", "navy", "gray-and-white"], mat: "cotton", styles: ["캐주얼", "빈티지", "미니멀", "걸리시"], w: 1, occ: ["casual", "campus"], tier: "low", seasons: ALL },
  { c: "top", en: "{c} vintage band-style washed tee (no readable text)", ko: "{c} 빈티지 워싱 티", colors: ["black", "charcoal", "washed blue"], mat: "washed cotton", styles: ["빈티지", "스트릿", "아메카지"], w: 0, occ: ["casual", "night"], tier: "low", seasons: ALL },
  { c: "top", en: "{c} fitted turtleneck knit", ko: "{c} 폴라 니트", colors: ["black", "cream", "camel", "gray", "brown"], mat: "fine wool knit", styles: ["미니멀", "모던", "클래식", "페미닌"], w: 2, occ: ["casual", "work", "date"], tier: "mid", seasons: WINTER },
  { c: "top", en: "{c} square-neck knit top with a cardigan layer", ko: "{c} 스퀘어넥 니트", colors: ["ivory", "baby pink", "black"], mat: "soft knit", styles: ["페미닌", "걸리시"], g: "F", w: 1, occ: ["date", "casual"], tier: "mid", seasons: COOL },
  { c: "top", en: "{c} knit vest over a white shirt", ko: "{c} 니트 조끼 레이어드", colors: ["cream", "navy", "brown", "forest green"], mat: "knit", styles: ["캠퍼스룩", "빈티지", "클래식", "걸리시"], w: 2, occ: ["campus", "casual"], tier: "low", seasons: COOL },
  { c: "top", en: "{c} soft blouse", ko: "{c} 블라우스", colors: ["ivory", "light blue", "white"], mat: "chiffon", styles: ["오피스룩", "페미닌", "클래식"], g: "F", w: 0, occ: ["work", "date"], tier: "mid", seasons: ALL, minAge: 23 },
  { c: "top", en: "{c} plain dress shirt", ko: "{c} 셔츠 (출근용)", colors: ["white", "light blue"], mat: "cotton poplin", styles: ["오피스룩", "클래식"], w: 0, occ: ["work"], tier: "mid", seasons: ALL, job: "office", minAge: 23 },
  { c: "top", en: "{c} quarter-zip knit (business casual)", ko: "{c} 반집업 니트", colors: ["navy", "charcoal", "oatmeal"], mat: "wool knit", styles: ["오피스룩", "모던", "시티보이"], w: 2, occ: ["work", "casual"], tier: "mid", seasons: WINTER, minAge: 23 },
  { c: "top", en: "{c} dry-fit training t-shirt", ko: "{c} 기능성 운동 티", colors: ["black", "gray", "navy"], mat: "polyester dry-fit", styles: ["스포티"], w: 0, occ: ["workout"], tier: "low", seasons: ALL },
  { c: "top", en: "{c} sports bra under a cropped long-sleeve workout top", ko: "{c} 운동용 크롭 긴팔", colors: ["black", "gray", "dusty pink"], mat: "stretch jersey", styles: ["스포티"], g: "F", w: 0, occ: ["workout"], tier: "mid", seasons: ALL },
  { c: "top", en: "{c} staff polo shirt (plain, no logo)", ko: "{c} 트레이너 근무복 티", colors: ["black", "navy"], mat: "pique cotton", styles: ["스포티"], w: 0, occ: ["work"], tier: "low", seasons: ALL, job: "gym" },
  { c: "top", en: "{c} sleeveless training tank top", ko: "{c} 나시 운동복", colors: ["black", "gray", "white"], mat: "cotton jersey", styles: ["스포티"], g: "M", w: 0, occ: ["workout"], tier: "low", seasons: ALL },
  { c: "top", en: "{c} faded old t-shirt for home", ko: "{c} 목 늘어난 집 티", colors: ["gray", "white", "navy"], mat: "worn cotton", styles: ["캐주얼", "복합"], w: 0, occ: ["home"], tier: "low", seasons: ALL },

  /* ── 하의 ── */
  { c: "bottom", en: "{c} wide-leg jeans", ko: "{c} 와이드 데님", colors: ["light-wash", "mid-wash", "dark-wash"], mat: "denim", styles: ["캐주얼", "스트릿", "캠퍼스룩", "빈티지", "Y2K", "시티보이"], w: 1, occ: ["campus", "casual", "date"], tier: "low", seasons: ALL },
  { c: "bottom", en: "{c} straight-leg jeans", ko: "{c} 일자 청바지", colors: ["mid-wash", "dark-wash", "black"], mat: "denim", styles: ["캐주얼", "미니멀", "아메카지", "클래식", "모던"], w: 1, occ: ["casual", "campus", "date", "work"], tier: "mid", seasons: ALL },
  { c: "bottom", en: "{c} low-rise baggy cargo pants", ko: "{c} 카고 팬츠", colors: ["khaki", "black", "gray", "beige"], mat: "cotton twill", styles: ["스트릿", "Y2K", "고프코어", "시티보이"], w: 1, occ: ["casual", "campus"], tier: "low", seasons: ALL, maxAge: 32 },
  { c: "bottom", en: "{c} pleated mini skirt worn with thick black tights", ko: "{c} 플리츠 미니스커트 + 검정 스타킹", colors: ["gray", "black", "navy", "beige"], mat: "wool blend", styles: ["걸리시", "Y2K", "캠퍼스룩", "페미닌"], g: "F", w: 1, occ: ["campus", "date", "casual"], tier: "low", seasons: COOL, maxAge: 30 },
  { c: "bottom", en: "{c} long knit skirt with boots", ko: "{c} 니트 롱스커트", colors: ["oatmeal", "charcoal", "brown"], mat: "knit", styles: ["페미닌", "미니멀", "클래식"], g: "F", w: 2, occ: ["casual", "date", "work"], tier: "mid", seasons: WINTER },
  { c: "bottom", en: "{c} flared black slacks", ko: "{c} 부츠컷 슬랙스", colors: ["black", "charcoal"], mat: "poly-wool", styles: ["스트릿", "미니멀", "모던", "Y2K"], w: 1, occ: ["casual", "date", "campus"], tier: "low", seasons: ALL },
  { c: "bottom", en: "{c} wide sweatpants", ko: "{c} 와이드 트레이닝 팬츠", colors: ["heather gray", "black", "navy"], mat: "cotton fleece", styles: ["캐주얼", "스포티", "스트릿", "캠퍼스룩"], w: 2, occ: ["casual", "home", "campus", "night"], tier: "low", seasons: COOL },
  { c: "bottom", en: "{c} chino pants", ko: "{c} 치노 팬츠", colors: ["beige", "khaki", "navy", "olive"], mat: "cotton twill", styles: ["아메카지", "시티보이", "캐주얼", "클래식"], w: 1, occ: ["casual", "work", "campus"], tier: "mid", seasons: ALL },
  { c: "bottom", en: "{c} corduroy pants", ko: "{c} 골덴 바지", colors: ["brown", "cream", "olive", "charcoal"], mat: "corduroy", styles: ["빈티지", "아메카지", "캠퍼스룩", "시티보이"], w: 2, occ: ["casual", "campus"], tier: "mid", seasons: WINTER },
  { c: "bottom", en: "{c} tailored slacks", ko: "{c} 슬랙스", colors: ["charcoal", "navy", "black", "beige"], mat: "wool blend", styles: ["오피스룩", "모던", "클래식", "미니멀"], w: 1, occ: ["work", "date"], tier: "mid", seasons: ALL, minAge: 23 },
  { c: "bottom", en: "{c} leggings", ko: "{c} 레깅스", colors: ["black", "charcoal"], mat: "stretch nylon", styles: ["스포티"], g: "F", w: 1, occ: ["workout"], tier: "mid", seasons: ALL },
  { c: "bottom", en: "{c} running shorts over leggings", ko: "{c} 러닝 쇼츠 + 레깅스", colors: ["black", "navy"], mat: "nylon", styles: ["스포티", "고프코어"], w: 0, occ: ["workout"], tier: "mid", seasons: ALL },
  { c: "bottom", en: "{c} jogger training pants", ko: "{c} 조거 팬츠", colors: ["black", "gray", "navy"], mat: "polyester", styles: ["스포티", "캐주얼"], w: 1, occ: ["workout", "casual", "work"], tier: "low", seasons: ALL },
  { c: "bottom", en: "{c} plaid pajama pants", ko: "{c} 체크 잠옷 바지", colors: ["navy", "gray", "baby pink"], mat: "flannel", styles: ["캐주얼", "복합"], w: 1, occ: ["home"], tier: "low", seasons: COOL },

  /* ── 아우터 ── */
  { c: "outer", en: "{c} short puffer jacket", ko: "{c} 숏패딩", colors: ["black", "cream", "gray", "navy", "brown"], mat: "nylon down", styles: ["캐주얼", "스트릿", "캠퍼스룩", "고프코어", "스포티", "시티보이", "Y2K"], w: 3, occ: ["campus", "casual", "night", "travel"], tier: "mid", seasons: ["winter"] },
  { c: "outer", en: "{c} long padded parka", ko: "{c} 롱패딩", colors: ["black", "navy", "charcoal"], mat: "nylon down", styles: ["캐주얼", "스포티", "캠퍼스룩"], w: 3, occ: ["campus", "casual", "night", "work"], tier: "mid", seasons: ["winter"] },
  { c: "outer", en: "{c} fleece zip-up jacket", ko: "{c} 플리스 집업", colors: ["cream", "charcoal", "brown", "black"], mat: "boa fleece", styles: ["고프코어", "캐주얼", "아메카지", "캠퍼스룩", "걸리시"], w: 2, occ: ["campus", "casual", "home"], tier: "mid", seasons: WINTER },
  { c: "outer", en: "{c} varsity jacket", ko: "{c} 바시티 재킷", colors: ["navy", "black", "burgundy", "forest green"], mat: "wool and leather-look sleeves", styles: ["스트릿", "캠퍼스룩", "Y2K", "아메카지", "스포티"], w: 2, occ: ["campus", "casual"], tier: "mid", seasons: WINTER, maxAge: 30 },
  { c: "outer", en: "{c} duffle coat", ko: "{c} 떡볶이 코트", colors: ["navy", "camel", "cream", "charcoal"], mat: "wool", styles: ["캠퍼스룩", "클래식", "걸리시", "시티보이"], w: 3, occ: ["campus", "casual", "date"], tier: "mid", seasons: ["winter"] },
  { c: "outer", en: "{c} faux-shearling aviator jacket", ko: "{c} 무스탕", colors: ["brown", "black", "cream"], mat: "faux suede and shearling", styles: ["빈티지", "Y2K", "아메카지", "페미닌"], w: 3, occ: ["casual", "date"], tier: "mid", seasons: ["winter"] },
  { c: "outer", en: "{c} oversized denim trucker jacket over a hoodie", ko: "{c} 데님 재킷", colors: ["light-wash", "mid-wash"], mat: "denim", styles: ["빈티지", "스트릿", "아메카지", "캐주얼"], w: 1, occ: ["casual", "campus"], tier: "low", seasons: ["spring", "fall"] },
  { c: "outer", en: "{c} cropped padded jacket", ko: "{c} 크롭 패딩", colors: ["silver", "black", "cream", "baby pink"], mat: "glossy nylon", styles: ["Y2K", "걸리시", "스트릿"], g: "F", w: 3, occ: ["casual", "date", "night"], tier: "mid", seasons: ["winter"], maxAge: 30 },
  { c: "outer", en: "{c} single-breasted wool coat", ko: "{c} 울 코트", colors: ["camel", "charcoal", "black", "oatmeal"], mat: "wool", styles: ["미니멀", "모던", "클래식", "오피스룩", "페미닌"], w: 3, occ: ["work", "date", "casual"], tier: "high", seasons: ["winter"], minAge: 24 },
  { c: "outer", en: "{c} quilted liner jacket", ko: "{c} 퀼팅 자켓", colors: ["olive", "black", "beige"], mat: "quilted nylon", styles: ["시티보이", "아메카지", "미니멀", "모던"], w: 2, occ: ["casual", "work"], tier: "mid", seasons: WINTER },
  { c: "outer", en: "{c} lightweight windbreaker shell", ko: "{c} 바람막이", colors: ["black", "navy", "forest green", "gray"], mat: "nylon shell", styles: ["고프코어", "스포티"], w: 1, occ: ["workout", "casual", "travel"], tier: "mid", seasons: ["spring", "fall", "winter"] },
  { c: "outer", en: "{c} zip-up training jacket", ko: "{c} 트랙 재킷", colors: ["black", "navy"], mat: "polyester", styles: ["스포티", "스트릿", "Y2K"], w: 1, occ: ["workout", "casual", "work"], tier: "low", seasons: COOL },
  { c: "outer", en: "{c} hooded long padded coat with fur trim", ko: "{c} 퍼 후드 롱패딩", colors: ["black", "cream"], mat: "nylon down", styles: ["페미닌", "캐주얼", "모던"], w: 3, occ: ["casual", "work", "night"], tier: "high", seasons: ["winter"] },

  /* ── 신발 ── */
  { c: "shoes", en: "{c} chunky retro running sneakers", ko: "{c} 레트로 러닝화", colors: ["gray", "silver", "cream", "white"], mat: "mesh and suede", styles: ["캐주얼", "스트릿", "캠퍼스룩", "Y2K", "고프코어", "시티보이"], w: 1, occ: ["campus", "casual", "travel"], tier: "mid" },
  { c: "shoes", en: "{c} low-top canvas sneakers", ko: "{c} 캔버스 스니커즈", colors: ["white", "black", "cream"], mat: "canvas", styles: ["캐주얼", "빈티지", "캠퍼스룩", "미니멀", "아메카지"], w: 0, occ: ["campus", "casual"], tier: "low" },
  { c: "shoes", en: "{c} leather low-top court sneakers", ko: "{c} 가죽 스니커즈", colors: ["white", "off-white", "black"], mat: "leather", styles: ["미니멀", "모던", "캐주얼", "클래식", "시티보이"], w: 0, occ: ["casual", "work", "date"], tier: "mid" },
  { c: "shoes", en: "{c} suede short boots", ko: "{c} 스웨이드 앵클부츠", colors: ["brown", "black", "beige"], mat: "suede", styles: ["빈티지", "페미닌", "아메카지", "클래식"], w: 2, occ: ["casual", "date"], tier: "mid", seasons: WINTER },
  { c: "shoes", en: "{c} sheepskin-style short winter boots", ko: "{c} 어그 부츠", colors: ["chestnut", "black", "beige"], mat: "suede and wool lining", styles: ["캐주얼", "걸리시", "Y2K", "캠퍼스룩"], g: "F", w: 3, occ: ["casual", "campus", "home"], tier: "mid", seasons: ["winter"] },
  { c: "shoes", en: "{c} penny loafers with white socks", ko: "{c} 페니 로퍼", colors: ["black", "dark brown"], mat: "leather", styles: ["캠퍼스룩", "클래식", "걸리시", "시티보이", "미니멀"], w: 0, occ: ["campus", "date", "work"], tier: "mid" },
  { c: "shoes", en: "{c} chunky clogs worn with socks", ko: "{c} 클로그", colors: ["white", "black", "beige"], mat: "rubber", styles: ["스트릿", "캐주얼", "고프코어"], w: 0, occ: ["casual", "home", "night"], tier: "low" },
  { c: "shoes", en: "{c} trail sneakers", ko: "{c} 트레일 러닝화", colors: ["gray", "black", "olive"], mat: "mesh", styles: ["고프코어", "스포티"], w: 1, occ: ["workout", "casual", "travel"], tier: "mid" },
  { c: "shoes", en: "{c} running shoes", ko: "{c} 러닝화", colors: ["white", "black", "gray"], mat: "knit mesh", styles: ["스포티"], w: 0, occ: ["workout", "work"], tier: "mid" },
  { c: "shoes", en: "{c} plain derby shoes", ko: "{c} 더비 슈즈", colors: ["black", "dark brown"], mat: "leather", styles: ["오피스룩", "클래식", "모던"], w: 0, occ: ["work", "date"], tier: "mid", minAge: 23 },
  { c: "shoes", en: "{c} slide slippers with socks", ko: "{c} 슬리퍼 + 양말", colors: ["black", "gray"], mat: "rubber", styles: ["캐주얼", "스포티", "복합"], w: 0, occ: ["home", "night", "workout"], tier: "low" },

  /* ── 모자 ── */
  { c: "hat", en: "{c} washed baseball cap", ko: "{c} 볼캡", colors: ["black", "navy", "beige", "gray"], mat: "washed cotton", styles: ["스트릿", "캐주얼", "스포티", "Y2K", "빈티지", "시티보이"], w: 0, occ: ["casual", "campus", "night", "workout"], tier: "low" },
  { c: "hat", en: "{c} ribbed beanie", ko: "{c} 비니", colors: ["black", "gray", "cream", "brown"], mat: "acrylic knit", styles: ["스트릿", "캐주얼", "고프코어", "아메카지", "캠퍼스룩", "미니멀"], w: 1, occ: ["casual", "campus", "night"], tier: "low", seasons: WINTER },
  { c: "hat", en: "{c} fluffy ear-flap trapper hat", ko: "{c} 귀달이 모자", colors: ["cream", "brown", "black"], mat: "faux fur", styles: ["걸리시", "Y2K", "고프코어"], g: "F", w: 2, occ: ["casual", "night"], tier: "low", seasons: ["winter"] },

  /* ── 가방 ── */
  { c: "bag", en: "{c} canvas tote bag", ko: "{c} 에코백", colors: ["ivory", "black"], mat: "canvas", styles: ["캐주얼", "캠퍼스룩", "빈티지", "미니멀"], w: 0, occ: ["campus", "casual"], tier: "low" },
  { c: "bag", en: "{c} simple nylon backpack", ko: "{c} 백팩", colors: ["black", "navy", "gray"], mat: "nylon", styles: ["캠퍼스룩", "캐주얼", "고프코어", "시티보이", "스포티"], w: 0, occ: ["campus", "work", "travel"], tier: "low" },
  { c: "bag", en: "{c} small shoulder bag", ko: "{c} 숄더백", colors: ["black", "brown", "silver", "cream"], mat: "faux leather", styles: ["Y2K", "걸리시", "페미닌", "미니멀", "모던"], g: "F", w: 0, occ: ["date", "casual"], tier: "mid" },
  { c: "bag", en: "{c} crossbody sling bag", ko: "{c} 크로스백", colors: ["black", "gray", "olive"], mat: "nylon", styles: ["스트릿", "고프코어", "시티보이", "스포티"], w: 0, occ: ["casual", "night", "travel"], tier: "low" },
  { c: "bag", en: "{c} structured leather tote", ko: "{c} 가죽 토트백", colors: ["black", "camel", "dark brown"], mat: "leather", styles: ["오피스룩", "모던", "클래식", "미니멀"], w: 0, occ: ["work"], tier: "high", minAge: 24 },
  { c: "bag", en: "{c} gym duffel bag", ko: "{c} 짐백", colors: ["black", "gray"], mat: "nylon", styles: ["스포티"], w: 0, occ: ["workout"], tier: "low" },

  /* ── 액세서리 ── */
  { c: "accessory", en: "{c} over-ear headphones", ko: "{c} 헤드폰", colors: ["white", "black", "silver"], mat: "plastic", styles: ["스트릿", "Y2K", "캐주얼", "캠퍼스룩", "미니멀", "시티보이"], w: 0, occ: ["campus", "casual", "travel"], tier: "mid" },
  { c: "accessory", en: "{c} wired earphones", ko: "{c} 유선 이어폰", colors: ["white"], mat: "plastic", styles: ["Y2K", "빈티지", "걸리시", "캠퍼스룩"], w: 0, occ: ["campus", "casual"], tier: "low" },
  { c: "accessory", en: "{c} chunky knit scarf", ko: "{c} 머플러", colors: ["gray", "cream", "burgundy", "camel", "black"], mat: "wool knit", styles: ["캐주얼", "캠퍼스룩", "클래식", "미니멀", "페미닌"], w: 2, occ: ["campus", "casual", "date", "work"], tier: "low", seasons: ["winter"] },
  { c: "accessory", en: "{c} thin chain necklace", ko: "{c} 얇은 목걸이", colors: ["silver"], mat: "silver", styles: ["미니멀", "Y2K", "스트릿", "페미닌", "모던"], w: 0, occ: ["casual", "date"], tier: "low" },
  { c: "accessory", en: "{c} simple wrist watch", ko: "{c} 손목시계", colors: ["silver", "black"], mat: "metal", styles: ["클래식", "오피스룩", "모던", "아메카지", "시티보이"], w: 0, occ: ["work", "casual"], tier: "mid" },
  { c: "accessory", en: "{c} hair claw clip", ko: "{c} 집게핀", colors: ["black", "brown", "cream"], mat: "acetate", styles: ["캐주얼", "미니멀", "걸리시", "페미닌", "스포티"], g: "F", w: 0, occ: ["home", "workout", "casual"], tier: "low" },
  { c: "accessory", en: "{c} disposable face mask", ko: "{c} 마스크", colors: ["black", "white"], mat: "nonwoven", styles: ["스트릿", "캐주얼", "복합"], w: 0, occ: ["night", "casual", "travel"], tier: "low" },
  { c: "accessory", en: "{c} knit gloves", ko: "{c} 니트 장갑", colors: ["gray", "black", "cream"], mat: "knit", styles: ["캐주얼", "캠퍼스룩", "걸리시"], w: 1, occ: ["casual", "campus"], tier: "low", seasons: ["winter"] },
  { c: "accessory", en: "{c} smart fitness band", ko: "{c} 스마트 밴드", colors: ["black"], mat: "silicone", styles: ["스포티"], w: 0, occ: ["workout", "work"], tier: "mid" },
  { c: "accessory", en: "{c} barista apron (plain, no logo)", ko: "{c} 바리스타 앞치마", colors: ["dark brown", "black"], mat: "canvas", styles: ["빈티지", "캐주얼", "미니멀", "복합"], w: 0, occ: ["work"], tier: "low", job: "cafe" },
  { c: "accessory", en: "{c} employee ID lanyard", ko: "{c} 사원증 목걸이", colors: ["navy", "black"], mat: "fabric", styles: ["오피스룩", "복합"], w: 0, occ: ["work"], tier: "low", job: "office", minAge: 23 },
];
