// 구도·분위기 참고 카드.
// 사용자가 준 실제 인물 인스타 사진들을 보고 '어떻게 찍었는지'만 글로 옮긴 것이다.
// 그 사진들은 이미지 모델에 절대 보내지 않고, 레포에도 넣지 않는다. 얼굴·인물은 옮기지 않는다.
// 요청마다 사진 종류·장소·시간·캐릭터 습관에 맞는 카드를 1장씩만 고른다.

import { rng } from "./compat";
import type { Look, ShotKind } from "./lookTypes";
import type { PostCropKind } from "./postCrop";

export type RefTag = "indoor" | "outdoor" | "night" | "day" | "faceHidden" | "faceVisible" | "pets" | "cap" | "winter" | "home" | "transit" | "campus" | "cafe" | "gym" | "pcbang" | "food" | "desk" | "work" | "shop" | "mask" | "car" | "salon";

export type RefCard = {
  id: string;
  role: "composition" | "style";
  kinds: ShotKind[];
  tags: RefTag[];
  text: string;
  /** 어떤 참고 사진에서 왔는지 (한국어 메모) */
  noteKo: string;
  /** 거울 셀카처럼 장소가 정해진 구도: 지금 하는 일 대신 이 장소에서 찍는다 (영어) */
  place?: string;
  /** 이 태그가 없으면 고르지 않는다 (예: 원룸 현관 거울은 집에 있을 때만) */
  needs?: RefTag[];
  /** 이 중 하나라도 있어야 고른다 */
  needsAny?: RefTag[];
  /** 이 호감도 아래면 고르지 않는다 (DM에서만 알 수 있다) */
  minAffinity?: number;
  /** 주로 이 성별의 구도 (다른 성별은 덜 고른다) */
  gender?: "남성" | "여성";
  /** 일상(daily) 사진이라도 캐릭터 얼굴이 나오는 셀카 구도 */
  selfie?: boolean;
  /** 어울리는 때 (장소·시간·분위기·호감도, 한국어) */
  fits?: string;
  /** 고르는 비중 (기본 1). 눈에 띄는 구도는 낮춰서 가끔만 나오게 */
  weight?: number;
  /** 이 카드의 거리·자르기가 셀카 기본 구도(팔 길이, 머리~어깨)보다 우선한다 */
  framing?: boolean;
  /**
   * 생성한 뒤에 잘라 내는 구도. 이미지 모델에는 sourceText(얼굴이 다 나온 원본)로 그리게 하고,
   * 품질 검사를 통과하면 얼굴 위치를 찾아 기울이고 잘라 text 같은 사진으로 만든다
   */
  postCrop?: PostCropKind;
  /** postCrop 카드에서 이미지 모델·품질 검사에 쓰는 원본 구도 (영어) */
  sourceText?: string;
  /** 어울리는 성격: 캐릭터의 분위기·인상과 맞으면 더 자주, 반대면 덜 고른다 */
  persona?: "playful" | "chic" | "calm";
};

export const COMPOSITION_CARDS: RefCard[] = [
  {
    id: "corridor-fullbody",
    role: "composition",
    kinds: ["ootd_full", "friend", "story"],
    tags: ["indoor", "home", "night", "day"],
    text: "Full-body shot in a long apartment corridor lit by fluorescent ceiling panels, a small green emergency-exit sign glowing at the far end; phone propped up or held by a friend at chest height about 2.5 m away; subject roughly centered but casual — hands in pockets, weight on one leg, shoulders relaxed; slight wide-angle perspective so the floor tiles lead to the shoes; plain walls, doors on the side.",
    noteKo: "(a) 아파트 복도 전신, 비상구 표시등, 손 주머니",
  },
  {
    id: "turned-closeup-selfie",
    role: "composition",
    kinds: ["selfie", "profile", "story"],
    tags: ["indoor", "home", "night", "faceVisible"],
    text: "Very close front-camera selfie with the face turned toward a three-quarter or near-profile view, eyes glancing at the lens; the edge of the phone or the hand holding it slightly visible at the frame edge; warm indoor lamp light; soft focus, slightly low resolution.",
    noteKo: "(b) 옆으로 돌린 근접 셀카, 폰 가장자리 보임",
  },
  {
    id: "night-hood-mask",
    role: "composition",
    kinds: ["night", "profile", "story"],
    tags: ["outdoor", "night", "faceHidden", "winter"],
    text: "Night shot outdoors: hood up over the hair, a plain disposable mask over the lower face, one hand resting on top of the head, looking away from the camera; a brick wall and a small parking lot behind; harsh direct phone flash or orange streetlight; visible noise and grain.",
    noteKo: "(c) 후드·마스크, 손 머리 위, 벽돌 벽 주차장, 플래시",
    needs: ["mask"],
  },
  {
    id: "mirror-phone-cover",
    role: "composition",
    kinds: ["mirror", "profile"],
    tags: ["indoor", "home", "day", "faceHidden"],
    text: "Mirror selfie where the phone covers most of the face; hair falls naturally over the shoulders; a plain white curtain or wall behind; simple top; soft daylight from the side; the phone and the hand holding it are clearly in the reflection.",
    noteKo: "(d) 폰으로 얼굴 가린 거울 셀카, 흰 커튼",
  },
  {
    id: "topdown-asphalt",
    role: "composition",
    kinds: ["ootd_top", "story"],
    tags: ["outdoor", "day"],
    text: "Self-taken top-down OOTD: arm extended above the head, camera pointing down at the outfit and shoes standing on asphalt with a painted yellow road line; only the lips and chin barely at the top edge, a few hair strands falling into the frame; one hand or sleeve visible at the frame edge.",
    noteKo: "(e) 아스팔트 노란 선, 입술만 위에 걸림, 머리카락이 프레임에",
  },
  {
    id: "topdown-crosswalk",
    role: "composition",
    kinds: ["ootd_top", "story"],
    tags: ["outdoor", "day", "faceHidden"],
    text: "Self-taken top-down OOTD on crosswalk stripes or sidewalk paving blocks; strong phone wide-angle distortion (shoulders large at the top, shoes small at the bottom); her raised arm or the edge of the phone at the top corner, the chin or hair at the top edge; only the free hand visible lower.",
    noteKo: "(f) 횡단보도·보도블록, 광각 왜곡, 헤드폰, 얼굴 잘림",
  },
  {
    id: "topdown-cap",
    role: "composition",
    kinds: ["ootd_top", "profile"],
    tags: ["outdoor", "day", "cap", "faceHidden"],
    text: "Self-taken top-down outfit photo wearing a baseball cap: the brim and the lower face (lips, chin) peek in at the top edge, her raised arm holding the phone enters from a top corner, outfit and shoes standing on gray pavement fill the frame.",
    noteKo: "(g) 볼캡 쓴 항공샷 (얼굴 전체를 가리지는 않게)",
    needs: ["cap"],
  },
  {
    id: "bed-closeup",
    role: "composition",
    kinds: ["selfie", "night", "story"],
    tags: ["indoor", "home", "night", "faceVisible"],
    text: "Lying in bed, close-up front-camera selfie from above, a hand near the mouth, one eye half closed, knit sleeve visible, pillow and blanket texture, dim warm bedside light.",
    noteKo: "(h) 침대에 누워 찍은 근접 셀카, 한쪽 눈 감음",
    needs: ["home"],
  },
  {
    id: "desk-head-rest",
    role: "composition",
    kinds: ["selfie", "daily", "story"],
    tags: ["indoor", "campus", "day", "desk", "faceVisible"],
    text: "Head resting sideways on folded arms on a desk in a university lecture room or library, front camera at desk level, sleepy eyes looking at the lens, other desks soft in the background (adult university student, no school uniform).",
    noteKo: "(i) 강의실 책상에 엎드린 셀카 (교복 금지)",
  },
  {
    id: "pet-selfie",
    role: "composition",
    kinds: ["selfie", "daily", "profile"],
    tags: ["indoor", "home", "day", "pets", "faceVisible"],
    text: "Selfie holding a pet close to the cheek, cozy sweater, soft window daylight, slightly washed-out exposure; the pet is the focus as much as the face.",
    noteKo: "(j) 반려동물 안고 찍은 셀카, 흰 스웨터",
  },
  {
    id: "sleeve-closeup",
    role: "composition",
    kinds: ["selfie", "profile", "night"],
    tags: ["indoor", "faceHidden", "winter"],
    text: "Extreme close-up selfie where the lower face is hidden behind a hoodie sleeve or drawstrings; only the eyes and brows are sharp; slightly tilted frame.",
    noteKo: "(k) 후드 소매로 얼굴 아래를 가린 초근접",
  },
  {
    id: "backlit-window",
    role: "composition",
    kinds: ["selfie", "profile", "story"],
    tags: ["indoor", "day", "faceHidden"],
    text: "Hazy backlit selfie against a bright window, the face partly behind a sleeve or hand, overexposed background, low contrast, soft glow around the hair.",
    noteKo: "(l) 창가 역광, 소매로 일부 가림, 날아간 배경",
  },
  {
    id: "snack-lips",
    role: "composition",
    kinds: ["selfie", "daily"],
    tags: ["indoor", "cafe", "food", "faceHidden"],
    text: "Holding a small snack or a strawberry against the lips so part of the face is hidden, soft blur, close framing.",
    noteKo: "(m) 딸기를 입술에 댄 사진",
  },
  {
    id: "subway-mask",
    role: "composition",
    kinds: ["selfie", "night", "daily", "story"],
    tags: ["indoor", "transit", "winter", "faceHidden"],
    text: "Seated subway selfie in winter: black mask and scarf, only the eyes visible, the seat and dark window reflections behind, flat fluorescent light.",
    noteKo: "(n) 지하철 좌석, 검정 마스크·목도리, 눈만 보임",
    needs: ["transit", "mask"],
  },
  // 아래는 참고 사진이 아니라 흔한 한국 인스타 구도
  {
    id: "elevator-mirror",
    role: "composition",
    kinds: ["mirror", "ootd_full"],
    tags: ["indoor", "home", "faceHidden", "faceVisible"],
    text: "Elevator mirror selfie: phone held at chest or face height, brushed-metal walls, floor buttons glowing at the side, slight fisheye from the phone wide lens.",
    noteKo: "엘리베이터 거울 셀카",
    place: "in the elevator of the building they are in (an ordinary elevator, nothing else visible behind)",
  },
  {
    id: "entrance-mirror",
    role: "composition",
    kinds: ["mirror", "ootd_full"],
    tags: ["indoor", "home", "faceHidden", "faceVisible"],
    text: "Full-length mirror by the studio-apartment entrance: tiled entry floor with a few pairs of shoes, shoe cabinet, door frame; phone at face height in the reflection; slightly cluttered real home.",
    noteKo: "원룸 현관 전신 거울",
    place: "at home, at the full-length mirror by the front door",
    needs: ["home"],
  },
  {
    id: "restroom-mirror",
    role: "composition",
    kinds: ["mirror"],
    tags: ["indoor", "cafe", "faceVisible", "faceHidden"],
    text: "Cafe restroom mirror selfie: tiled wall, small sink, warm moody light, phone held near the chin.",
    noteKo: "카페 화장실 거울",
    place: "in the restroom of the place they are at, in front of the sink mirror",
  },
  {
    id: "fitting-room",
    role: "composition",
    kinds: ["mirror", "ootd_full"],
    tags: ["indoor", "faceVisible", "faceHidden"],
    text: "Fitting-room mirror selfie: curtain behind, hanger hooks, a pile of clothes on the stool, bright overhead light.",
    noteKo: "피팅룸 거울",
    place: "in a clothing-store fitting room",
    needs: ["shop"],
  },
  {
    id: "gym-mirror",
    role: "composition",
    kinds: ["mirror", "ootd_full", "selfie"],
    tags: ["indoor", "gym", "faceVisible", "work"],
    text: "Gym mirror selfie between sets: racks and dumbbells in the reflection, phone held at chest height, slightly sweaty, harsh overhead gym lights.",
    noteKo: "헬스장 거울",
    place: "at the gym, in front of the wall mirror",
    needs: ["gym"],
  },
  {
    id: "friend-walking",
    role: "composition",
    kinds: ["friend", "ootd_full", "story"],
    tags: ["outdoor", "day", "winter", "faceVisible"],
    text: "Taken by a friend from about 3 m while walking on a winter street: caught mid-step, looking aside or laughing, slight motion blur on the hands, other pedestrians soft in the background.",
    noteKo: "친구가 찍어 준 걷는 사진",
  },
  {
    id: "friend-cafe",
    role: "composition",
    kinds: ["friend", "profile"],
    tags: ["indoor", "cafe", "day", "faceVisible"],
    text: "Taken by a friend across a cafe table: waist-up, the character mid-sentence or reaching for the cup, the table edge and drinks in the foreground.",
    noteKo: "카페에서 친구가 찍어 줌",
  },
  {
    id: "cafe-table",
    role: "composition",
    kinds: ["daily", "story"],
    tags: ["indoor", "cafe", "day"],
    text: "Rear-camera shot from the seat looking down at a cafe table: drink, phone, maybe a laptop corner and the character's sleeve-covered hand; window light.",
    noteKo: "카페 테이블",
  },
  {
    id: "pcbang-desk",
    role: "composition",
    kinds: ["daily", "night", "story"],
    tags: ["indoor", "pcbang", "night"],
    text: "From the seat at a PC bang: a monitor showing a blurry game screen (no readable UI text), RGB keyboard glow, mouse, an energy-drink can, neighbor booths dim in the background.",
    noteKo: "PC방 모니터·키보드",
    needs: ["pcbang"],
  },
  {
    id: "desk-overhead",
    role: "composition",
    kinds: ["daily", "story"],
    tags: ["indoor", "desk", "home", "campus"],
    text: "Top-down phone shot of a desk: laptop or drawing tablet, sketchbook, pens, a snack and the character's hand holding a stylus; desk-lamp light.",
    noteKo: "책상 위",
  },
  {
    id: "food-table",
    role: "composition",
    kinds: ["daily", "story"],
    tags: ["indoor", "food"],
    text: "Food on a restaurant table shot from a seated angle: steaming bowl or plates, chopsticks in the character's hand at the frame edge, stainless table.",
    noteKo: "식당 음식",
  },
  {
    id: "window-view",
    role: "composition",
    kinds: ["daily", "story"],
    tags: ["transit", "outdoor", "day", "winter"],
    text: "Rear-camera shot through a bus or subway window: winter street or Han River view, reflections on the glass, part of the seat visible.",
    noteKo: "버스 창밖 풍경",
    needs: ["transit"],
  },
  {
    id: "counter-work",
    role: "composition",
    kinds: ["daily", "story"],
    tags: ["indoor", "work", "cafe"],
    text: "Behind the cafe counter: espresso machine, milk pitcher, a latte with simple latte art held in the character's hand, apron edge visible.",
    noteKo: "카페 카운터",
    needs: ["work"],
  },
  {
    id: "gym-floor",
    role: "composition",
    kinds: ["daily", "story"],
    tags: ["indoor", "gym", "work"],
    text: "Gym floor from the character's view: a barbell rack, plates, a water bottle and a towel on the bench, phone held at hip height.",
    noteKo: "헬스장 바닥",
    needs: ["gym"],
  },
  {
    id: "book-cat",
    role: "composition",
    kinds: ["daily", "story"],
    tags: ["indoor", "home", "pets", "night"],
    text: "Open book or manuscript on a bed or desk with a cat sleeping on it, warm lamp light, the character's hand resting on the page.",
    noteKo: "책 위의 고양이",
    needs: ["pets"],
  },
  {
    id: "run-path",
    role: "composition",
    kinds: ["daily", "friend", "story"],
    tags: ["outdoor", "day", "winter", "gym"],
    text: "Riverside running path at dawn, phone held at chest height while catching breath, running shoes and leggings in frame, breath fog, pale sky.",
    noteKo: "새벽 러닝 코스",
    needs: ["gym"],
  },
  {
    id: "shopping-bags",
    role: "composition",
    kinds: ["daily", "story"],
    tags: ["outdoor", "day", "shop"],
    text: "Shopping bags (plain, no logos) held in one hand on a shopping street, the character's shoes and the pavement in the lower frame.",
    noteKo: "쇼핑백",
  },
  {
    id: "night-street-flash",
    role: "composition",
    kinds: ["night", "friend"],
    tags: ["outdoor", "night", "faceVisible", "winter"],
    text: "Night alley or cafe street, friend-taken with direct flash: the character squinting slightly, background dark with a few neon signs (no readable text), noisy shadows.",
    noteKo: "밤 골목 플래시",
  },
  {
    id: "profile-side",
    role: "composition",
    kinds: ["profile", "friend"],
    tags: ["outdoor", "indoor", "day", "faceVisible"],
    text: "Side-profile shot looking out of a window or down the street, taken by a friend at shoulder height, soft natural light on the profile.",
    noteKo: "옆모습",
  },
  {
    id: "profile-natural",
    role: "composition",
    kinds: ["profile", "selfie"],
    tags: ["indoor", "outdoor", "day", "faceVisible"],
    text: "Natural front-camera selfie at arm's length, slightly above eye level, small head tilt, shoulders cropped, plain everyday background.",
    noteKo: "자연스러운 셀카",
  },
  {
    id: "bed-pillow-selfie",
    role: "composition",
    kinds: ["night", "selfie", "story"],
    tags: ["indoor", "home", "night", "faceVisible"],
    text: "Lying on her side in bed, cheek pressed into an ivory satin pillow, the phone held slightly above, the face filling most of the frame and tilted, a plain white tee, warm dim bedside light, a sleepy pouty look.",
    noteKo: "(참고 셀카 1) 침대에 옆으로 누워 베개에 볼 대고 찍은 셀카",
    needs: ["home", "night"],
    minAffinity: 60,
    fits: "늦은 밤 집, 잘 준비할 때, 호감도 높을 때",
  },
  {
    id: "car-seat-selfie",
    role: "composition",
    kinds: ["daily", "selfie", "story"],
    tags: ["indoor", "car", "day", "faceVisible"],
    text: "Passenger or back-seat selfie in a car: the seatbelt across the chest diagonally, arm-extended front camera from a low side angle, subject off-center, snack bags and a backpack on the seat, daylight through the windows.",
    noteKo: "(참고 셀카 2) 차 조수석·뒷좌석 안전벨트 셀카",
    needs: ["car"],
    selfie: true,
    fits: "이동 중, 여행 가는 차 안",
  },
  {
    id: "chin-hand-closeup",
    role: "composition",
    kinds: ["selfie", "profile"],
    tags: ["indoor", "home", "cafe", "faceVisible"],
    text: "Close selfie with the chin resting in her palm, head slightly tilted, a soft pastel phone filter, a little soft focus.",
    noteKo: "(참고 셀카 3) 손바닥에 턱 괴고 찍은 근접 셀카",
    needsAny: ["home", "cafe"],
    fits: "집이나 카페",
  },
  {
    id: "v-sign-closeup",
    role: "composition",
    kinds: ["selfie"],
    tags: ["faceVisible"],
    text: "Playful very close selfie: eyes closed and smiling, V-sign fingers right in front of the lens partly covering one eye or the nose, the fingers soft-focused.",
    noteKo: "(참고 셀카 4) 눈 감고 웃으며 렌즈 앞 브이",
    minAffinity: 40,
    fits: "기분 좋을 때, 호감도 중간 이상",
  },
  {
    id: "food-wink-selfie",
    role: "composition",
    kinds: ["daily", "selfie"],
    tags: ["indoor", "cafe", "food", "faceVisible"],
    text: "Holding a fork with a strawberry or a bite of dessert near her cheek and winking, the food big and slightly soft in the foreground, cafe table behind.",
    noteKo: "(참고 셀카 5) 포크에 딸기·디저트 들고 윙크",
    needsAny: ["cafe", "food"],
    selfie: true,
    fits: "카페, 디저트 먹을 때",
  },
  {
    id: "low-angle-closeup",
    role: "composition",
    kinds: ["selfie", "night"],
    tags: ["faceVisible"],
    text: "Extreme close-up selfie with the phone below the chin, the face cropped at the forehead, looking down into the lens, the collar of the outer jacket at the bottom of the frame.",
    noteKo: "(참고 셀카 6) 턱 아래에서 올려 찍은 근접 셀카 (주로 남자)",
    gender: "남성",
    fits: "편한 때, 밤",
  },
  {
    id: "salon-mirror-selfie",
    role: "composition",
    kinds: ["mirror", "profile"],
    tags: ["indoor", "salon", "cafe", "day", "faceVisible", "faceHidden"],
    text: "Mirror selfie in a bright minimal interior (hair salon or cafe): the phone with a clear case held at eye level partly covering the face, head turned to a three-quarter angle, nails visible, upper-to-mid body in the mirror.",
    noteKo: "(참고 셀카 7) 미용실·카페의 밝은 거울 셀카, 폰으로 얼굴 일부 가림",
    place: "in front of a large mirror in a bright minimal hair salon or cafe",
    needsAny: ["salon", "cafe"],
    fits: "미용실 다녀온 날, 외출한 날",
  },
  {
    id: "lobby-mirror",
    role: "composition",
    kinds: ["mirror", "ootd_full"],
    tags: ["indoor", "campus", "work", "faceVisible", "faceHidden"],
    text: "Full-length mirror selfie at a mirrored wall or pillar in a building lobby: the phone held at chest or face height and visible in the reflection, head to shoes in frame, a little of the lobby floor and entrance behind.",
    noteKo: "건물 로비 전신 거울 (흔한 구도)",
    place: "at a full-length mirrored wall in the lobby of the building she is in",
  },
  {
    id: "rack-browse",
    role: "composition",
    kinds: ["daily", "story"],
    tags: ["indoor", "shop", "day", "night"],
    text: "Point-of-view shot while shopping: one hand pulling a hanger out of a crowded clothing rack, other garments packed around it, warm store lights, slightly tilted and a bit soft.",
    noteKo: "옷 가게에서 옷 고르는 손 (흔한 구도)",
    needs: ["shop"],
  },
  {
    id: "eye-closeup-tilt",
    role: "composition",
    kinds: ["selfie", "daily", "story"],
    tags: ["indoor", "home", "day", "faceVisible"],
    // 최종 모습 (자른 뒤). 이미지 모델은 얼굴을 잘라 내는 구도를 잘 따르지 않아서, 원본은 sourceText로 그리고 나중에 자른다
    text: "Extreme close-up selfie with the phone held very close just above the face, head tilted, the face cropped by the frame: one eye with its lashes (and a defined, slightly glittery eyeliner when she wears makeup) fills the upper part of the frame, the nose near the center, the lips (rosy or red tint when made up, natural color when bare-faced) cut off at the lower edge. Playful, candid, slightly off-axis framing. Below the face a sliver of a plain white tee and the room floor is visible. Soft indoor daylight, slight phone wide-lens distortion, no filter look.",
    sourceText: "Close selfie with the phone held just above eye level, head tilted a little: the whole face from the hairline to the chin fills most of the frame and is fully inside it; both eyes open and in sharp focus with detailed lashes (and a defined, slightly glittery eyeliner when she wears makeup), the lips (rosy or red tint when made up, natural color when bare-faced) fully visible. Nothing in front of the face. Playful, candid expression. Below the face a sliver of a plain white tee. Soft indoor daylight, slight phone wide-lens distortion, no filter look.",
    noteKo: "(참고 셀카 8) 폰을 얼굴 바로 위에 대고 고개를 기울여 눈·코·입이 잘리게 찍은 초근접 셀카 (얼굴이 다 나온 근접 셀카를 만든 뒤 기울여 잘라 낸다)",
    selfie: true,
    gender: "여성",
    weight: 0.55,
    postCrop: "eye-tilt",
    fits: "집이나 실내에서 장난스럽게, 낮, 편한 사이",
  },
  // ───────── 한국 Z세대 SNS 촬영 연출 (Z-gen 레퍼런스 팩에서 '어떻게 찍었는지'만 글로 옮김. 사진·인물은 쓰지 않는다) ─────────
  {
    id: "wide-05x-selfie",
    role: "composition",
    kinds: ["selfie", "daily", "story"],
    tags: ["faceVisible"],
    text: "0.5x ultra-wide front-camera selfie held high above: the head and shoulders small in the middle of the frame, the one extended arm stretching toward the lens IS holding the phone (so no phone is visible anywhere; the other hand, if visible, is empty), lots of the surrounding space visible, strong but natural ultra-wide edge distortion (walls curving), a playful look up into the lens.",
    noteKo: "(Z-13) 0.5배 광각 하이앵글 셀카",
    selfie: true,
    persona: "playful",
    framing: true,
    fits: "장난스러운 기분, 공간을 같이 담을 때",
  },
  {
    id: "half-face-crop",
    role: "composition",
    kinds: ["selfie", "story"],
    tags: ["faceVisible"],
    text: "Very close selfie where the frame deliberately cuts the face: only one eye, the nose and part of the lips are in frame, slightly tilted, hair strands across, casual and imperfect.",
    noteKo: "(Z-12) 얼빡샷·얼굴 일부가 잘린 근접 셀카",
    selfie: true,
    persona: "chic",
    framing: true,
    weight: 0.6,
    fits: "편한 사이, 집이나 실내",
  },
  {
    id: "high-angle-selfie",
    role: "composition",
    kinds: ["selfie", "story"],
    tags: ["faceVisible"],
    text: "Selfie from a clearly high angle (the phone is the camera, so no phone is visible): the arm raised above the head, chin down, eyes looking up into the lens, the face small and the shoulders and a bit of the outfit visible below.",
    noteKo: "(Z-13) 하이앵글 셀카",
    selfie: true,
    persona: "playful",
    fits: "언제나",
  },
  {
    id: "low-angle-friend",
    role: "composition",
    kinds: ["friend", "ootd_full"],
    tags: ["outdoor", "day"],
    text: "A friend took it from a low angle (phone near knee height, tilted up): legs look long, the sky or building tops behind her, she looks down at the camera or away, slightly off-center.",
    noteKo: "(Z-15) 로우앵글 친구 촬영",
    persona: "chic",
    fits: "밖, 낮, 외출 OOTD",
  },
  {
    id: "digicam-flash",
    role: "composition",
    kinds: ["friend", "night", "story", "daily"],
    tags: ["night", "faceVisible"],
    text: "Compact digital camera with direct on-camera flash: bright flash-lit skin, slightly blown highlights, dark falloff behind, a little red-eye-free glare, the vintage digicam color and slight softness (no date stamp, no text).",
    noteKo: "(Z-07·추가 자료) 디카 플래시 감성",
    persona: "playful",
    fits: "밤, 친구랑 놀 때, 파티",
  },
  {
    id: "window-side-light",
    role: "composition",
    kinds: ["selfie", "daily", "story", "profile"],
    tags: ["indoor", "day", "faceVisible"],
    text: "By a window with soft natural side light falling across one side of the face, the arm extended, part of the room and window frame in the background, calm unposed look.",
    noteKo: "(Z-10) 창가 자연광 셀카",
    selfie: true,
    persona: "calm",
    fits: "낮, 집·카페 창가",
  },
  {
    id: "photobooth-4cut",
    role: "composition",
    kinds: ["daily", "story"],
    tags: ["indoor", "faceVisible"],
    text: "A Korean photo booth print (인생네컷 style): one vertical strip of four frames of her (and maybe a friend) with four different poses — cute, silly face, heart hands, laughing — against a plain studio backdrop, the strip photographed lying on a table or held in a hand. No logos or readable text on the strip.",
    noteKo: "(Z-16) 포토부스·인생네컷",
    selfie: true,
    persona: "playful",
    weight: 0.7,
    fits: "친구랑 놀 때, 데이트 후",
  },
  {
    id: "motion-blur-snap",
    role: "composition",
    kinds: ["friend", "night", "story", "daily"],
    tags: ["faceVisible"],
    text: "Candid snap with natural motion blur: she is turning or laughing as the photo is taken, slight blur on the hair and hands, the face still recognizable, tilted imperfect framing.",
    noteKo: "(Z-11) 자연스럽게 흔들린 사진",
    persona: "playful",
    weight: 0.7,
    fits: "이동 중, 밤, 신났을 때",
  },
  {
    id: "playful-face",
    role: "composition",
    kinds: ["selfie", "story"],
    tags: ["faceVisible"],
    text: "Playful selfie with a silly expression: puffed cheeks or a scrunched nose or a tongue-out wink, one hand making a small gesture near the face (from the opposite arm to the phone), off-center framing.",
    noteKo: "(Z-04) 장난스러운 표정·포즈",
    selfie: true,
    persona: "playful",
    fits: "기분 좋을 때, 친한 사이",
  },
  {
    id: "nonchalant-gaze",
    role: "composition",
    kinds: ["selfie", "friend", "mirror", "profile"],
    tags: ["faceVisible"],
    text: "Nonchalant photo: expressionless or barely-there smile, the gaze off to the side or down at the phone screen instead of the lens, body turned away, cool and unbothered.",
    noteKo: "(Z-03·Z-08) 무심한 표정·시선 처리",
    persona: "chic",
    fits: "언제나 (시크한 성격)",
  },
  {
    id: "photo-dump",
    role: "composition",
    kinds: ["daily", "story"],
    tags: ["faceVisible"],
    text: "An Instagram photo dump: one image laid out as a casual 2x2 or 3-panel collage of today's moments — a selfie of her, her coffee or food, the view or sky, her outfit or shoes — each panel a different phone snapshot with its own light and angle, no borders text or stickers.",
    noteKo: "(Z-14·Z-15) 일상 포토덤프",
    selfie: true,
    weight: 0.6,
    fits: "하루를 정리할 때, 여행·주말",
  },
];

export const STYLE_CARDS: RefCard[] = [
  { id: "frontcam-soft", role: "style", kinds: ["selfie", "profile", "night", "story"], tags: ["faceVisible"], text: "Front-camera softness: slight blur, mild sensor noise, mild compression, auto exposure, no beauty filter.", noteKo: "전면 카메라 특유의 소프트함" },
  { id: "warm-indoor", role: "style", kinds: [], tags: ["indoor", "night", "home"], text: "Warm tungsten indoor light with a yellowish white balance and soft shadows.", noteKo: "따뜻한 실내등" },
  { id: "flash-night", role: "style", kinds: ["night"], tags: ["night", "outdoor"], text: "Direct phone flash at night: bright subject, quick falloff into a dark background, hard shadow behind, visible noise.", noteKo: "밤 플래시" },
  { id: "washed-daylight", role: "style", kinds: [], tags: ["day", "indoor"], text: "Soft overcast daylight from a window, slightly washed out and low contrast.", noteKo: "물 빠진 낮빛" },
  { id: "fluorescent", role: "style", kinds: [], tags: ["indoor", "transit", "campus", "gym", "pcbang"], text: "Flat cool fluorescent light with a faint greenish tint.", noteKo: "형광등" },
  { id: "winter-street", role: "style", kinds: [], tags: ["outdoor", "day", "winter"], text: "Cold winter daylight: muted colors, crisp low sun shadows, breath slightly visible.", noteKo: "겨울 거리 빛" },
  { id: "faded-filter", role: "style", kinds: [], tags: [], text: "Mild faded film-style filter from a free app: lifted blacks, warm highlights, a little grain.", noteKo: "물 빠진 필름 필터" },
  { id: "cool-clean", role: "style", kinds: [], tags: [], text: "Neutral-cool clean phone color, true whites, lightly sharpened, no heavy filter.", noteKo: "깨끗한 쿨톤" },
  { id: "bright-airy", role: "style", kinds: [], tags: ["day"], text: "Slightly brightened, airy exposure with soft pastel tones, like a light in-app filter.", noteKo: "밝고 화사한 필터" },
];

/** 프로필 유형·전신 방식별로 쓸 수 있는 구도 카드 */
export const CARD_ALLOW: Record<string, string[]> = {
  mirror_partial: ["mirror-phone-cover", "elevator-mirror", "entrance-mirror", "salon-mirror-selfie"],
  natural_selfie: ["profile-natural", "turned-closeup-selfie", "backlit-window", "chin-hand-closeup"],
  cafe: ["friend-cafe", "snack-lips"],
  night_flash: ["night-street-flash", "night-hood-mask"],
  side_profile: ["profile-side"],
  cap: [],
  friend_taken: ["friend-walking", "friend-cafe"],
  travel: [],
  mood_no_face: ["backlit-window"],
  "ootd_full:mirror": ["elevator-mirror", "entrance-mirror", "fitting-room", "gym-mirror", "lobby-mirror"],
  "ootd_full:friend": ["corridor-fullbody", "friend-walking"],
};

export type CardContext = {
  kind: ShotKind;
  tags: RefTag[];
  look: Look;
  seed: string;
  /** 이 카드들 중에서만 (프로필 유형·전신 방식에 맞게) */
  allow?: string[];
  /** DM 호감도 (모르면 제한 없음) */
  affinity?: number;
  gender?: "남성" | "여성";
  /** 이 구도 카드를 쓴다 (개발자 미리보기용) */
  force?: string;
};

/** 캐릭터 분위기: 외형의 분위기(vibe)·인상 문구로 정한다 */
function personaOf(look: Look): RefCard["persona"] | null {
  const t = `${look.face.vibe ?? ""} ${look.face.impression ?? ""}`;
  if (/playful|cute|lovely|bright|cheer|장난|귀여|발랄|러블리|밝/i.test(t)) return "playful";
  if (/chic|cold|aloof|cool|sharp|시크|도도|차가|무심/i.test(t)) return "chic";
  if (/calm|pure|innocent|gentle|soft|차분|청순|맑|단아/i.test(t)) return "calm";
  return null;
}

function scoreCard(card: RefCard, ctx: CardContext) {
  if (card.role === "composition" && ctx.allow && !ctx.allow.includes(card.id)) return 0;
  if (card.kinds.length && !card.kinds.includes(ctx.kind)) return 0;
  if (card.needs?.some((t) => !ctx.tags.includes(t))) return 0;
  if (card.needsAny && !card.needsAny.some((t) => ctx.tags.includes(t))) return 0;
  if (card.minAffinity != null && ctx.affinity != null && ctx.affinity < card.minAffinity) return 0;
  let v = 1;
  for (const t of card.tags) if (ctx.tags.includes(t)) v += 1.5;
  // 실내/실외, 낮/밤이 어긋나면 크게 깎는다
  const clash: [RefTag, RefTag][] = [
    ["indoor", "outdoor"],
    ["outdoor", "indoor"],
    ["night", "day"],
    ["day", "night"],
  ];
  for (const [a, b] of clash) if (card.tags.includes(a) && !card.tags.includes(b) && ctx.tags.includes(b) && !ctx.tags.includes(a)) v *= 0.15;
  const p = ctx.look.photography;
  if (card.tags.includes("faceHidden")) v *= p.faceExposure === "hidden" ? 2.2 : p.faceExposure === "partial" ? 1.4 : 0.35;
  if (card.tags.includes("faceVisible")) v *= p.faceExposure === "full" ? 1.8 : p.faceExposure === "partial" ? 1 : 0.5;
  if (card.tags.includes("pets") && !ctx.tags.includes("pets")) v = 0;
  if (card.tags.includes("cap") && !ctx.tags.includes("cap")) v *= 0.2;
  for (const t of ["gym", "pcbang", "cafe", "campus", "transit", "work", "food"] as RefTag[]) if (card.tags.includes(t) && !ctx.tags.includes(t)) v *= 0.2;
  if (card.gender && ctx.gender && card.gender !== ctx.gender) v *= 0.3;
  // 캐릭터 성격(분위기·인상)에 맞는 연출을 더 자주: 장난스러운 사람은 0.5배·인생네컷, 시크한 사람은 무심한 시선
  if (card.persona) {
    const mine = personaOf(ctx.look);
    if (mine) v *= mine === card.persona ? 2.5 : 0.45;
  }
  return v * (card.weight ?? 1);
}

function pickCard(cards: RefCard[], ctx: CardContext, salt: string): RefCard | null {
  const r = rng(`${ctx.seed}:${salt}`);
  const scored = cards.map((c) => [c, scoreCard(c, ctx)] as const).filter(([, s]) => s > 0);
  if (!scored.length) return null;
  const total = scored.reduce((a, [, s]) => a + s * s, 0);
  let x = r() * total;
  for (const [c, s] of scored) {
    x -= s * s;
    if (x <= 0) return c;
  }
  return scored[scored.length - 1][0];
}

/** 이번 요청에 맞는 구도 카드 1장과 분위기 카드 1장 */
export function chooseCards(ctx: CardContext): { composition: RefCard | null; style: RefCard | null } {
  const forced = ctx.force ? COMPOSITION_CARDS.find((c) => c.id === ctx.force) : undefined;
  const composition = forced ?? pickCard(COMPOSITION_CARDS, ctx, "comp");
  const p = ctx.look.photography;
  const toneCard: Partial<Record<typeof p.colorTone, string>> = { faded: "faded-filter", cool: "cool-clean", bright: "bright-airy", warm: "warm-indoor" };
  let style = pickCard(STYLE_CARDS, ctx, "style");
  // 캐릭터의 색감 취향이 있으면 가끔 그쪽으로
  const pref = toneCard[p.colorTone];
  if (pref && rng(`${ctx.seed}:tone`)() < 0.35) style = STYLE_CARDS.find((s) => s.id === pref) ?? style;
  if (ctx.tags.includes("night") && p.flash !== "never" && rng(`${ctx.seed}:flash`)() < (p.flash === "often" ? 0.7 : 0.4)) style = STYLE_CARDS.find((s) => s.id === "flash-night") ?? style;
  return { composition, style };
}
