import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Character } from "./characters";
import { rng } from "./compat";
import { todayKST } from "./events";
import { jobKindOf, signalsOf, type JobKind, type Signals } from "./lookGen";
import { basicsOf, getLook } from "./lookStore";
import type { Look, LookBasics, WardrobeItem } from "./lookTypes";

// 하루 일정·날씨·오늘의 옷.
// 같은 날 같은 시간대의 사진(카페 셀카, 항공샷, 전신, 스토리)은 모두 같은 옷을 입는다.
// 옷은 집에 오거나 운동하거나 씻거나 데이트 준비 같은 일이 있을 때만 바뀐다.

const DATA = process.env.DATA_DIR || path.join(process.cwd(), ".data");

/* ───────── 시간대 ───────── */

export const SLOTS = ["dawn", "morning", "afternoon", "evening", "night", "late"] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_KO: Record<Slot, string> = { dawn: "새벽", morning: "오전", afternoon: "오후", evening: "저녁", night: "밤", late: "늦은 밤" };
const SLOT_EN: Record<Slot, string> = { dawn: "early morning before sunrise", morning: "morning", afternoon: "afternoon", evening: "early evening after sunset", night: "night", late: "late night after midnight" };

export function kstNow(now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600_000);
  const hour = k.getUTCHours();
  const slot: Slot = hour < 5 ? "late" : hour < 8 ? "dawn" : hour < 12 ? "morning" : hour < 17 ? "afternoon" : hour < 21 ? "evening" : "night";
  return { date: todayKST(now), hour, minute: k.getUTCMinutes(), weekday: k.getUTCDay(), slot };
}

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];
export function weekdayOf(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/* ───────── 날씨 (서울 12월 겨울, 날짜로 정해짐) ───────── */

export type Weather = { lowC: number; highC: number; sky: "clear" | "cloudy" | "light snow" | "hazy"; en: string; ko: string };

export function weatherFor(date: string): Weather {
  const r = rng(`weather:${date}`);
  const month = Number(date.slice(5, 7));
  const winter = month === 12 || month <= 2;
  const base = winter ? -3 : month <= 4 || month >= 10 ? 10 : 22;
  const low = Math.round(base - 3 + r() * 5);
  const high = low + 5 + Math.round(r() * 4);
  const sky = (["clear", "clear", "cloudy", "cloudy", winter ? "light snow" : "cloudy", "hazy"] as const)[Math.floor(r() * 6)];
  const skyKo = { clear: "맑고 건조함", cloudy: "흐림", "light snow": "눈발이 조금 날림", hazy: "미세먼지로 뿌연 날" }[sky];
  const season = winter ? "winter" : month <= 5 ? "spring" : month <= 8 ? "summer" : "autumn";
  return {
    lowC: low,
    highC: high,
    sky,
    en: `Seoul ${season}, ${sky} day, around ${low}°C to ${high}°C${winter ? ", cold dry air, people in padded jackets, bare trees" : ""}`,
    ko: `서울 ${low}~${high}도, ${skyKo}`,
  };
}

/* ───────── 활동 ───────── */

export type Mode = "out" | "work" | "workout" | "home";
export type Activity = {
  key: string;
  /** 지금 하는 일 (한국어) */
  ko: string;
  /** 장소 (한국어) */
  place: string;
  /** 이미지 프롬프트용 장소·행동 (영어) */
  en: string;
  indoor: boolean;
  mode: Mode;
};

const A = (key: string, ko: string, place: string, en: string, indoor: boolean, mode: Mode): Activity => ({ key, ko, place, en, indoor, mode });

const ACT = {
  sleep: A("sleep", "자는 중", "집", "in bed in a small studio apartment, lights off except a phone screen", true, "home"),
  home: A("home", "집에서 쉬는 중", "원룸", "relaxing at home in a small Korean studio apartment (one-room), bed and desk in the same room", true, "home"),
  commute: A("commute", "지하철로 이동 중", "지하철", "riding the Seoul subway, standing or seated, winter commuters around", true, "out"),
  lecture: A("lecture", "강의 듣는 중", "학교 강의실", "in a university lecture room with rows of desks", true, "out"),
  library: A("library", "도서관에서 과제 중", "학교 도서관", "at a desk in a campus library with a laptop", true, "out"),
  campusCafe: A("campusCafe", "학교 앞 카페에서 과제 중", "학교 앞 카페", "at a small cafe near campus with an iced drink and a laptop", true, "out"),
  studio: A("studio", "실기실에서 작업 중", "실기실", "in a university art studio room with easels, paint and drawing tablets", true, "out"),
  drawing: A("drawing", "집에서 그림 그리는 중", "원룸 책상", "at a small desk at home with a drawing tablet, desk lamp on", true, "home"),
  shopping: A("shopping", "쇼핑하는 중", "성수동 거리", "walking around a trendy shopping street in Seongsu-dong with small shopping bags", false, "out"),
  thrift: A("thrift", "구제샵 구경 중", "구제 옷가게", "browsing racks in a crowded vintage clothing shop", true, "out"),
  friends: A("friends", "친구들이랑 노는 중", "술집·포차", "at a casual pub (pocha) with friends, soju glasses and side dishes on the table", true, "out"),
  cafeWork: A("cafeWork", "카페 카운터에서 일하는 중", "망원동 카페", "behind the counter of a small neighborhood cafe, espresso machine and cups", true, "work"),
  band: A("band", "합주실에서 연습 중", "합주실", "in a small rehearsal studio with amps, a mic stand and a guitar", true, "out"),
  lpHome: A("lpHome", "집에서 LP 듣는 중", "원룸", "at home with a record player and a stack of LPs, warm lamp", true, "home"),
  run: A("run", "새벽 러닝 중", "한강 러닝 코스", "on a riverside running path along the Han River at dawn, breath fog in the cold", false, "workout"),
  gymPt: A("gymPt", "헬스장에서 PT 수업 중", "동네 헬스장", "at a neighborhood gym floor between PT sessions, racks and mirrors", true, "work"),
  gymWorkout: A("gymWorkout", "헬스장에서 운동 중", "헬스장", "working out at a neighborhood gym, racks, dumbbells and mirrors", true, "workout"),
  mealPrep: A("mealPrep", "집에서 도시락 싸는 중", "집 부엌", "in a small home kitchen packing lunch boxes", true, "home"),
  office: A("office", "회사에서 일하는 중", "판교 사무실", "at a desk in an open-plan office with a monitor and an employee lanyard", true, "out"),
  lunch: A("lunch", "점심 먹는 중", "회사 근처 식당", "at a busy Korean lunch restaurant", true, "out"),
  gukbap: A("gukbap", "퇴근하고 국밥 먹는 중", "국밥집", "at a gukbap restaurant after work, steaming bowl on a stainless table", true, "out"),
  pcbang: A("pcbang", "PC방에서 게임 중", "PC방", "at a PC bang (internet cafe) with rows of gaming monitors and RGB keyboards", true, "out"),
  football: A("football", "집에서 해외축구 보는 중", "자취방", "at home watching a late-night football match on TV or laptop", true, "home"),
  publisher: A("publisher", "출판사에서 원고 보는 중", "출판사 사무실", "at a desk in a small publishing house office with stacks of manuscripts and red pens", true, "out"),
  bookstore: A("bookstore", "동네 서점 들른 중", "동네 서점", "browsing a small neighborhood bookstore with warm lights", true, "out"),
  nightWalk: A("nightWalk", "밤 산책 중", "동네 골목", "walking a quiet residential street at night under streetlights", false, "out"),
  convenience: A("convenience", "편의점 들른 중", "편의점", "at a convenience store at night, bright fluorescent shelves", true, "out"),
  catsHome: A("catsHome", "집에서 고양이랑 있는 중", "집", "at home with two cats, a desk lamp and books", true, "home"),
  basketball: A("basketball", "농구장에서 농구 중", "동네 농구장", "at an outdoor neighborhood basketball court in the cold", false, "workout"),
  gymCounter: A("gymCounter", "헬스장 카운터 알바 중", "헬스장 카운터", "at the front desk of a neighborhood gym", true, "work"),
  cooking: A("cooking", "닭가슴살 요리 중", "자취방 부엌", "cooking chicken breast in a tiny studio kitchen", true, "home"),
  walkOut: A("walkOut", "동네 걷는 중", "동네", "walking on a winter street in the neighborhood", false, "out"),
  homeDesk: A("homeDesk", "집에서 작업 중", "집 책상", "working at a home desk with a laptop", true, "home"),
  cafeSolo: A("cafeSolo", "카페에서 쉬는 중", "카페", "sitting at a quiet cafe with a drink", true, "out"),
} satisfies Record<string, Activity>;

type Day = Record<Slot, Activity>;

function scheduleFor(b: LookBasics, s: Signals, kind: JobKind, date: string): Day {
  const r = rng(`schedule:${b.name}:${date}`);
  const wd = weekdayOf(date);
  const weekend = wd === 0 || wd === 6;
  const hobby = (b.hobbies ?? []).join(" ");
  const nightHobby: Activity = s.gamer ? ACT.pcbang : /그림|웹툰|드로잉/.test(hobby) ? ACT.drawing : /축구/.test(hobby) ? ACT.football : s.pets ? ACT.catsHome : s.music ? ACT.lpHome : ACT.home;
  const eveningHobby: Activity =
    s.strength || s.gymJob ? ACT.gymWorkout : /농구/.test(hobby) ? ACT.basketball : s.fashion ? (r() < 0.5 ? ACT.shopping : ACT.thrift) : s.books ? ACT.bookstore : /산책/.test(hobby) ? ACT.nightWalk : r() < 0.4 ? ACT.friends : ACT.cafeSolo;
  switch (kind) {
    case "student": {
      const job = b.job ?? "";
      const partTime = /헬스장/.test(job) ? ACT.gymCounter : /카페/.test(job) ? ACT.cafeWork : null;
      if (weekend)
        return { dawn: ACT.sleep, morning: ACT.sleep, afternoon: s.fashion ? ACT.shopping : ACT.cafeSolo, evening: r() < 0.5 ? ACT.friends : eveningHobby, night: nightHobby, late: nightHobby.mode === "home" ? nightHobby : ACT.home };
      return {
        dawn: ACT.sleep,
        morning: r() < 0.5 ? ACT.commute : ACT.lecture,
        afternoon: /미대|디자인|미술/.test(job) ? ACT.studio : r() < 0.5 ? ACT.campusCafe : ACT.library,
        evening: partTime ?? eveningHobby,
        night: nightHobby,
        late: /그림|웹툰/.test(hobby) ? ACT.drawing : ACT.home,
      };
    }
    case "cafe":
      return { dawn: ACT.sleep, morning: ACT.cafeWork, afternoon: ACT.cafeWork, evening: s.music ? ACT.band : eveningHobby, night: s.music ? ACT.lpHome : nightHobby, late: ACT.home };
    case "gym":
      return { dawn: s.endurance ? ACT.run : ACT.sleep, morning: ACT.gymPt, afternoon: r() < 0.5 ? ACT.gymWorkout : ACT.gymPt, evening: ACT.gymPt, night: s.diet ? ACT.mealPrep : ACT.home, late: ACT.sleep };
    case "office": {
      const work = s.books ? ACT.publisher : ACT.office;
      if (weekend) return { dawn: ACT.sleep, morning: ACT.sleep, afternoon: s.books ? ACT.bookstore : ACT.cafeSolo, evening: eveningHobby, night: nightHobby, late: /축구/.test(hobby) ? ACT.football : ACT.home };
      return {
        dawn: ACT.sleep,
        morning: r() < 0.4 ? ACT.commute : work,
        afternoon: r() < 0.2 ? ACT.lunch : work,
        evening: /국밥/.test(hobby) ? ACT.gukbap : s.books ? ACT.bookstore : eveningHobby,
        night: s.books ? (r() < 0.5 ? ACT.nightWalk : ACT.catsHome) : nightHobby,
        late: /축구/.test(hobby) ? ACT.football : s.books ? ACT.convenience : ACT.home,
      };
    }
    default:
      return { dawn: ACT.sleep, morning: ACT.home, afternoon: ACT.cafeSolo, evening: eveningHobby, night: nightHobby, late: ACT.homeDesk };
  }
}

export function activityAt(c: Character, date: string, slot: Slot): Activity {
  const b = basicsOf(c);
  return scheduleFor(b, signalsOf(b), jobKindOf(b), date)[slot];
}

/* ───────── 오늘의 옷 ───────── */

export type DailyOutfit = {
  characterId: string;
  date: string;
  mode: Mode;
  /** 같은 날 옷이 바뀌면 올라간다 (데이트 준비 등) */
  rev: number;
  itemIds: string[];
  /** 같은 옷인지 비교하는 키 */
  key: string;
  reason?: string;
  createdAt: string;
};

type OutfitFile = Record<string, Partial<Record<Mode, DailyOutfit>>>;
const outfitFile = (date: string) => path.join(DATA, "outfits", `${date}.json`);

async function readOutfits(date: string): Promise<OutfitFile> {
  try {
    return JSON.parse(await readFile(outfitFile(date), "utf8")) as OutfitFile;
  } catch {
    return {};
  }
}
let writing: Promise<unknown> = Promise.resolve();
function mutateOutfits<T>(date: string, fn: (f: OutfitFile) => T): Promise<T> {
  const job = writing.then(async () => {
    const f = await readOutfits(date);
    const out = fn(f);
    await mkdir(path.dirname(outfitFile(date)), { recursive: true });
    const tmp = `${outfitFile(date)}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(f, null, 2));
    await rename(tmp, outfitFile(date));
    return out;
  });
  writing = job.catch(() => {});
  return job;
}

const OCC_FOR_MODE: Record<Mode, string[]> = { out: ["campus", "casual"], work: ["work"], workout: ["workout"], home: ["home"] };

/** 옷장에서 날씨·일정에 맞는 한 벌을 고른다 */
export function chooseOutfit(look: Look, b: LookBasics, date: string, mode: Mode, w: Weather, rev: number): string[] {
  const r = rng(`outfit:${look.seed}:${date}:${mode}:${rev}`);
  const kind = jobKindOf(b);
  const occ = new Set(OCC_FOR_MODE[mode]);
  // 직장인은 평일에 출근 옷, 학생은 캠퍼스·캐주얼
  const wd = weekdayOf(date);
  if (mode === "out" && kind === "office" && wd !== 0 && wd !== 6) occ.add("work");
  if (mode === "out" && (wd === 0 || wd === 6)) occ.add("date");
  const cold = w.highC < 8;
  const season = w.highC < 10 ? "winter" : w.highC < 20 ? "fall" : "summer";
  const score = (i: WardrobeItem) => {
    let v = i.preference;
    if (i.occasions.some((o) => occ.has(o))) v += 4;
    else if (mode !== "out") v -= 6;
    if (i.seasons.includes(season as WardrobeItem["seasons"][number])) v += 2;
    else v -= 4;
    if (mode === "out" && i.occasions.includes("home") && !i.occasions.includes("casual")) v -= 5;
    if (mode === "out" && i.occasions.length === 1 && i.occasions[0] === "workout") v -= 8;
    if (mode === "out" && i.occasions.length === 1 && i.occasions[0] === "work" && !occ.has("work")) v -= 8;
    if (look.fashion.palette.includes(i.color)) v += 1;
    return v + r() * 3;
  };
  const best = (cat: WardrobeItem["category"], filter: (i: WardrobeItem) => boolean = () => true) =>
    look.wardrobe
      .filter((i) => i.category === cat && filter(i))
      .sort((a, b2) => score(b2) - score(a))[0];
  const ids: string[] = [];
  const add = (i?: WardrobeItem) => i && ids.push(i.id);
  if (mode === "home") {
    add(best("top"));
    add(best("bottom"));
    return ids;
  }
  if (mode === "work") {
    // 업무용 옷이 있으면 (트레이너 근무복, 바리스타 앞치마)
    const top = best("top", (i) => i.occasions.includes("work")) ?? best("top");
    add(top);
    add(best("bottom", (i) => i.occasions.includes("work") || i.occasions.includes("workout") || i.occasions.includes("casual")));
    add(best("shoes", (i) => i.occasions.includes("work") || i.occasions.includes("workout") || i.occasions.includes("casual")));
    add(best("accessory", (i) => i.occasions.includes("work")));
    add(best("outer", (i) => i.warmth >= (cold ? 3 : 2)));
    return ids;
  }
  if (mode === "workout") {
    add(best("top", (i) => i.occasions.includes("workout")) ?? best("top"));
    add(best("bottom", (i) => i.occasions.includes("workout")) ?? best("bottom"));
    add(best("shoes", (i) => i.occasions.includes("workout")) ?? best("shoes"));
    add(best("outer", (i) => i.occasions.includes("workout") || i.warmth >= 2));
    return ids;
  }
  add(best("top", (i) => !cold || i.warmth >= 1));
  add(best("bottom"));
  add(best("outer", (i) => i.warmth >= (cold ? 3 : 2)) ?? best("outer"));
  add(best("shoes"));
  if (r() < 0.6) add(best("bag"));
  if (r() < 0.35 + (look.photography.profilePic === "cap" ? 0.3 : 0)) add(best("hat"));
  const acc = look.wardrobe.filter((i) => i.category === "accessory" && !i.occasions.every((o) => o === "work" || o === "workout")).sort((a, b2) => score(b2) - score(a));
  if (acc[0] && r() < 0.7) add(acc[0]);
  if (acc[1] && cold && /scarf|gloves/.test(acc[1].name) && r() < 0.5) add(acc[1]);
  return ids;
}

/** 이 날짜·상황의 옷. 처음 부르면 정해서 저장하고, 그 뒤로는 같은 옷을 돌려준다 */
export async function outfitFor(c: Character, look: Look, date: string, mode: Mode): Promise<DailyOutfit> {
  const existing = (await readOutfits(date))[c.id]?.[mode];
  if (existing && existing.itemIds.every((id) => look.wardrobe.some((i) => i.id === id))) return existing;
  return mutateOutfits(date, (f) => {
    const cur = f[c.id]?.[mode];
    if (cur && cur.itemIds.every((id) => look.wardrobe.some((i) => i.id === id))) return cur;
    const rev = (cur?.rev ?? -1) + 1;
    const itemIds = chooseOutfit(look, basicsOf(c), date, mode, weatherFor(date), rev);
    const o: DailyOutfit = { characterId: c.id, date, mode, rev, itemIds, key: `${date}:${c.id}:${mode}:${rev}`, createdAt: new Date().toISOString() };
    (f[c.id] ??= {})[mode] = o;
    return o;
  });
}

/** 데이트 준비·옷 갈아입기 같은 일이 있을 때만 옷을 바꾼다 */
export async function changeOutfit(c: Character, look: Look, date: string, mode: Mode, reason: string): Promise<DailyOutfit> {
  return mutateOutfits(date, (f) => {
    const rev = (f[c.id]?.[mode]?.rev ?? -1) + 1;
    const itemIds = chooseOutfit(look, basicsOf(c), date, mode, weatherFor(date), rev);
    const o: DailyOutfit = { characterId: c.id, date, mode, rev, itemIds, key: `${date}:${c.id}:${mode}:${rev}`, reason: reason.slice(0, 100), createdAt: new Date().toISOString() };
    (f[c.id] ??= {})[mode] = o;
    return o;
  });
}

export function outfitItems(look: Look, o: DailyOutfit): WardrobeItem[] {
  return o.itemIds.map((id) => look.wardrobe.find((i) => i.id === id)).filter((i): i is WardrobeItem => Boolean(i));
}

/** 이미지 프롬프트용 옷 묘사. 실내에서는 아우터를 벗어 둔다 */
export function describeOutfitEn(items: WardrobeItem[], indoor: boolean, opts: { shot?: "face" | "body" } = {}): string {
  const by = (cat: string) => items.filter((i) => i.category === cat).map((i) => i.name);
  const outer = by("outer");
  const parts = [
    `top: ${by("top").join(" + ") || "a plain top"}`,
    `bottom: ${by("bottom").join(", ") || "jeans"}`,
    outer.length ? (indoor ? `outerwear: ${outer.join(", ")} — taken off indoors (hung on the chair, held in the arm or not in frame)` : `outerwear worn: ${outer.join(", ")}`) : "",
    by("shoes").length ? `shoes: ${by("shoes").join(", ")}` : "",
    by("hat").length ? `hat: ${by("hat").join(", ")}` : "",
    by("bag").length ? `bag: ${by("bag").join(", ")}` : "",
    by("accessory").length ? `accessories: ${by("accessory").join(", ")}` : "",
  ].filter(Boolean);
  if (opts.shot === "face") parts.push("(only the parts above the chest may be visible)");
  return parts.join("; ");
}

export function describeOutfitKo(items: WardrobeItem[], indoor: boolean): string {
  const outer = items.filter((i) => i.category === "outer").map((i) => i.nameKo);
  const rest = items.filter((i) => i.category !== "outer").map((i) => i.nameKo);
  return `${rest.join(", ")}${outer.length ? ` / 겉옷: ${outer.join(", ")}${indoor ? " (실내라 벗어 둠)" : ""}` : ""}`;
}

/* ───────── 지금 상황 ───────── */

export type Situation = {
  date: string;
  slot: Slot;
  hour: number;
  weather: Weather;
  activity: Activity;
  outfit: DailyOutfit;
  items: WardrobeItem[];
  look: Look;
  timeEn: string;
};

export async function situationAt(c: Character, opts: { date?: string; slot?: Slot; mode?: Mode; look?: Look } = {}): Promise<Situation> {
  const now = kstNow();
  const date = opts.date ?? now.date;
  const slot = opts.slot ?? (opts.date && opts.date !== now.date ? "afternoon" : now.slot);
  const look = opts.look ?? (await getLook(c));
  const activity = activityAt(c, date, slot);
  const mode = opts.mode ?? activity.mode;
  // 자는 중·집에서는 집 옷, 그 밖에는 그날의 외출복
  const outfit = await outfitFor(c, look, date, mode);
  return {
    date,
    slot,
    hour: now.hour,
    weather: weatherFor(date),
    activity,
    outfit,
    items: outfitItems(look, outfit),
    look,
    timeEn: SLOT_EN[slot],
  };
}

const PHOTO_HABIT = (look: Look) => {
  const p = look.photography;
  const bits = [
    p.mirrorSelfie >= 55 ? "거울 셀카를 자주 찍음" : "거울 셀카는 가끔",
    p.topDown >= 55 ? "위에서 찍는 항공샷 OOTD를 즐겨 찍음" : "",
    p.faceExposure === "full" ? "얼굴은 잘 보여 주는 편" : p.faceExposure === "partial" ? "얼굴을 폰·손·마스크로 반쯤 가리는 편" : "얼굴은 거의 안 보여 주는 편",
    p.flash !== "never" ? "밤엔 플래시를 터뜨림" : "",
    p.subjects.length ? `자주 찍는 것: ${p.subjects.slice(0, 3).join(", ")}` : "",
  ];
  return bits.filter(Boolean).join(", ");
};

/** DM 시스템 프롬프트에 넣는 '지금 내 상황' (말과 사진이 어긋나지 않게) */
export async function situationText(c: Character): Promise<string> {
  try {
    const s = await situationAt(c);
    const m = kstNow();
    return `[지금 내 상황 — 말과 사진이 서로 맞도록]
- 지금: ${Number(s.date.slice(5, 7))}월 ${Number(s.date.slice(8, 10))}일 ${WEEKDAY_KO[weekdayOf(s.date)]}요일 ${m.hour}시쯤 (${SLOT_KO[s.slot]}), 날씨: ${s.weather.ko}
- 하는 일: ${s.activity.ko} (${s.activity.place}${s.activity.indoor ? ", 실내" : ", 실외"})
- 오늘 입은 옷: ${describeOutfitKo(s.items, s.activity.indoor)}
- 사진 습관: ${PHOTO_HABIT(s.look)}
이 상황과 어긋나는 말을 하지 마세요. 대화 중에 장소를 옮기거나(집에 옴, 운동 감, 씻음, 데이트 준비) 하면 그 흐름에 맞게 말하고, 사진 장면도 거기에 맞추세요.`;
  } catch (err) {
    console.error("상황 계산 실패", err);
    return "";
  }
}
