// 회귀 테스트 (E-1). 실제 서버 데이터를 건드리지 않게 별도 시험 서버에 대고 돌린다.
//   1) 시험 서버:  DATA_DIR=.data-test IMAGE_DRY_RUN=1 IMAGE_MOCK_429=2 IMAGE_RPM=120 npx next start -p 3100
//   2) 실행:      node scripts/regression.mjs [http://localhost:3100] [.data-test]
// 플레이어는 x-forwarded-for(IP)로 구분된다 (IP 기반 식별 그대로). 시험용 IP를 써서 시험 플레이어 파일만 만든다.
// 이미지는 모의 API(IMAGE_DRY_RUN)라 실제 이미지 호출 비용이 없다. 대화 품질 시험은 scripts/dm-quality.mjs.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";

const BASE = process.argv[2] || "http://localhost:3100";
const DATA = path.resolve(process.argv[3] || ".data-test");
const SALT = process.env.PLAYER_ID_SALT || "darak-dev";
const pid = (ip) => createHash("sha256").update(`${SALT}:${ip}`).digest("hex").slice(0, 20);
const playerFile = (ip) => path.join(DATA, "players", `${pid(ip)}.json`);
const kstToday = (offset = 0) => new Date(Date.now() + offset * 86_400_000 + 9 * 3600_000).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RUN_ID = `dup-${Date.now()}`;

let pass = 0;
let fail = 0;
const results = [];
function check(name, ok, detail = "") {
  (ok ? pass++ : fail++);
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? `  (${detail})` : ""}`);
}

async function call(ip, method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: { "cf-connecting-ip": ip, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

function seed(ip, state) {
  mkdirSync(path.join(DATA, "players"), { recursive: true });
  writeFileSync(playerFile(ip), JSON.stringify(state));
}
const read = (ip) => JSON.parse(readFileSync(playerFile(ip), "utf8"));
const baseState = (extra = {}) => ({
  profile: { nickname: "시험", age: 25, gender: "남성", job: "회사원", hobbies: "게임", personality: "보통", appearance: "" },
  follows: {},
  affinity: {},
  memories: {},
  days: {},
  likes: {},
  avatarUrl: null,
  face: null,
  isPublic: false,
  posts: [],
  stories: [],
  crowdFollowers: 0,
  notifications: [],
  inbox: {},
  partners: [],
  reputation: 100,
  flirts: {},
  money: 1000,
  job: null,
  investments: [],
  bookings: [],
  donated: 0,
  lastChat: {},
  lastPing: {},
  postLikes: {},
  saved: [],
  comments: {},
  ...extra,
});
const encounter = (fit0 = "good") => ({
  activityId: "cafe",
  title: "시험 이벤트",
  scene: "카페에서 옆자리 사람과 눈이 마주친다.",
  heroineHint: "옆자리 손님",
  choices: [
    { text: "안녕하세요", fit: fit0 },
    { text: "그냥 지나간다", fit: "neutral" },
    { text: "무시한다", fit: "bad" },
  ],
  outcomes: { good: "그 사람: 인스타 하세요?", neutral: "그 사람: 아 네", bad: "그 사람: …" },
});
const heroineInput = (name) => ({ name, tagline: "시험용 인물", greeting: "안녕하세요", gender: "여성", age: 24, job: "미술학원 강사" });
const userChars = () => {
  const f = path.join(DATA, "characters.json");
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [];
};

async function main() {
  console.log(`시험 서버 ${BASE} · 데이터 ${DATA}\n`);
  const me = await call("10.0.0.1", "GET", "/api/me");
  if (me.status !== 200) throw new Error(`시험 서버에 연결하지 못했어요 (${me.status})`);
  const offset = me.data.dayOffset ?? 0;
  const today = kstToday(offset);
  const yesterday = kstToday(offset - 1);

  // 1. IP 기반 식별 유지
  {
    seed("10.0.0.1", baseState({ money: 111 }));
    seed("10.0.0.2", baseState({ money: 222 }));
    const a = await call("10.0.0.1", "GET", "/api/me");
    const b = await call("10.0.0.2", "GET", "/api/me");
    check("1. IP 기반 플레이어 식별 (IP마다 다른 플레이어)", a.data.money === 111 && b.data.money === 222, `10.0.0.1→${a.data.money}, 10.0.0.2→${b.data.money}`);
  }

  // 2. 기존 플레이어 데이터 보존 (모르는 필드도 남는다)
  {
    seed("10.0.0.3", baseState({ money: 777, custom: { keep: true }, affinity: { "cha-yuna": 42 } }));
    await call("10.0.0.3", "PATCH", "/api/me", { readNotifications: true });
    const s = read("10.0.0.3");
    check("2. 기존 플레이어 데이터 보존", s.money === 777 && s.custom?.keep === true && s.affinity["cha-yuna"] === 42);
  }

  // 3·4. 히로인 생성 성공 + 날짜가 넘어간 뒤에도 원래 이벤트에 연결
  let heroineId = null;
  {
    seed("10.0.0.4", baseState({ days: { [yesterday]: { encounter: encounter(), chosen: 0, result: "good", outcomeText: "그 사람: 인스타 하세요?" } } }));
    const before = userChars().length;
    const r = await call("10.0.0.4", "POST", "/api/characters", { ...heroineInput("강서윤"), eventDate: yesterday });
    const s = read("10.0.0.4");
    heroineId = r.data?.id;
    check("3. 신규 히로인 생성 성공 (이벤트 연결까지 한 번에)", r.status === 201 && s.days[yesterday].heroineId === heroineId && s.follows[heroineId]?.status === "mutual", `status ${r.status}`);
    check("4. 히로인 생성 중 날짜가 바뀌어도 원래 이벤트(어제)에 연결", s.days[yesterday].heroineId === heroineId && !s.days[today]?.heroineId);
    // 5. 같은 이벤트로 다시 저장 → 새로 만들지 않고 같은 사람
    const again = await call("10.0.0.4", "POST", "/api/characters", { ...heroineInput("강서윤"), eventDate: yesterday });
    check("5a. 같은 이벤트 재요청 시 중복 생성 없음", again.data?.id === heroineId && userChars().length === before + 1, `status ${again.status}, 캐릭터 +${userChars().length - before}`);
  }
  // 5b. 동시에 두 번 → 하나만
  {
    seed("10.0.0.5", baseState({ days: { [today]: { encounter: encounter(), chosen: 0, result: "good" } } }));
    const before = userChars().length;
    const rs = await Promise.all([1, 2, 3].map(() => call("10.0.0.5", "POST", "/api/characters", { ...heroineInput("동시"), eventDate: today })));
    const ids = new Set(rs.filter((r) => r.data?.id).map((r) => r.data.id));
    check("5b. 동시 요청 3번 → 히로인 1명만", userChars().length - before === 1 && ids.size <= 1, `상태 ${rs.map((r) => r.status).join(",")}, 캐릭터 +${userChars().length - before}`);
  }
  // 5c. 연결할 수 없는 이벤트(bad) → 캐릭터를 만들지 않음 (고립된 캐릭터 없음)
  {
    seed("10.0.0.6", baseState({ days: { [today]: { encounter: encounter("bad"), chosen: 0, result: "bad" } } }));
    const before = userChars().length;
    const r = await call("10.0.0.6", "POST", "/api/characters", { ...heroineInput("고립"), eventDate: today });
    check("5c. 연결 불가 이벤트면 캐릭터를 만들지 않음", r.status === 409 && userChars().length === before, `status ${r.status} · ${r.data?.error}`);
  }

  // 6. 맞팔 결과와 실제 서버 데이터 일치 (선택 결과 문구 = 저장된 결과, 날짜 지정)
  {
    seed("10.0.0.7", baseState({ days: { [yesterday]: { encounter: { ...encounter(), characterId: "cha-yuna" } } } }));
    const r = await call("10.0.0.7", "POST", "/api/events/choose", { choice: 0, date: yesterday });
    const s = read("10.0.0.7");
    const me7 = await call("10.0.0.7", "GET", "/api/me");
    const real = s.follows["cha-yuna"]?.status;
    check(
      "6. 맞팔 표시 = 실제 팔로우 상태, 새로고침 뒤 결과문 유지",
      r.status === 200 && r.data.followStatus === real && me7.data.days[yesterday].outcome === s.days[yesterday].outcomeText,
      `응답 ${r.data.followStatus} / 저장 ${real}${s.follows["cha-yuna"]?.refused ? " (거절 기록)" : ""}`,
    );
  }

  // 7·8. 하루 종료 중복 요청 방지 + 월급 한 번만
  {
    seed("10.0.0.8", baseState({ money: 0, settledOn: today, job: { company: "시험", title: "사원", salary: 300, since: Date.now() } }));
    const before = (await call("10.0.0.8", "GET", "/api/me")).data.dayOffset;
    const from = kstToday(before);
    const rs = await Promise.all([1, 2, 3].map(() => call("10.0.0.8", "POST", "/api/day/end", { from })));
    const after = (await call("10.0.0.8", "GET", "/api/me")).data.dayOffset;
    const s = read("10.0.0.8");
    check("7. 하루 종료 3번 동시 요청 → 하루만 넘어감", after === before + 1, `dayOffset ${before}→${after}, advanced=${rs.map((r) => r.data.advanced).join(",")}`);
    check("8. 월급 한 번만 지급", s.money === Math.round(300 / 30), `money ${s.money}`);
  }

  // 9. 500개 이상 DM 기록 + 중복 없는 저장
  {
    const ip = "10.0.0.9";
    seed(ip, baseState({ follows: { "cha-yuna": { status: "mutual", since: Date.now() } }, affinity: { "cha-yuna": 50 } }));
    const msgs = Array.from({ length: 620 }, (_, i) => ({ id: `t-${i}`, role: i % 2 ? "model" : "user", content: `메시지 ${i}`, at: 1_700_000_000_000 + i * 1000 }));
    const a = await call(ip, "POST", "/api/dm/cha-yuna/log", { messages: msgs.slice(0, 500) });
    const b = await call(ip, "POST", "/api/dm/cha-yuna/log", { messages: msgs.slice(500) });
    const dup = await call(ip, "POST", "/api/dm/cha-yuna/log", { messages: msgs.slice(0, 300) });
    const got = await call(ip, "GET", "/api/dm/cha-yuna/log?limit=3000");
    check("9a. DM 기록 620개 저장·조회", a.data.added === 500 && b.data.added === 120 && got.data.total === 620);
    check("9b. 같은 메시지 다시 보내도 중복 저장 없음", dup.data.added === 0);
    // 기록 620개로도 답장 계획 요청이 막히지 않음 (최근 40개만 보낸다)
    const plan = await call(ip, "POST", "/api/dm/cha-yuna/plan", { messages: msgs.slice(-40).map(({ id, at, role, content }) => ({ id, at, role, content })) });
    check("9c. 긴 기록에서도 메시지 전송(답장 계획) 정상", plan.status === 200 && plan.data.plan?.replyAt > 0, `status ${plan.status}`);
    // 600개를 통째로 보내도 /api/chat이 400을 내지 않음 (예전 500개 상한)
    const big = await call(ip, "POST", "/api/chat", { characterId: "cha-yuna", messages: msgs.slice(0, 619).map(({ role, content }) => ({ role, content })), requestId: RUN_ID });
    check("9d. 620개 기록을 보내도 /api/chat이 거절하지 않음", big.status !== 400, `status ${big.status}`);
    const dupReq = await call(ip, "POST", "/api/chat", { characterId: "cha-yuna", messages: msgs.slice(-4).map(({ role, content }) => ({ role, content })), requestId: RUN_ID });
    check("11. 같은 요청(ID) 재전송 → 한 번만 처리 (호감도 중복 없음)", dupReq.status === 409);
  }

  // 10. 받은 편지함: 꺼내기 전에 서버 기록에 남김 (연결이 끊겨도 기록에서 복구)
  {
    const ip = "10.0.0.10";
    seed(ip, baseState({ follows: { "cha-yuna": { status: "mutual", since: Date.now() } }, inbox: { "cha-yuna": [{ text: "나지금 집\n\n너머해", at: Date.now() - 5000 }] } }));
    const r = await call(ip, "POST", "/api/dm/cha-yuna");
    const log = await call(ip, "GET", "/api/dm/cha-yuna/log");
    const s = read(ip);
    check("10. 받은 DM은 서버 기록에 먼저 저장된 뒤 편지함에서 빠짐", r.data.messages[0]?.id && log.data.messages.length === 2 && !s.inbox["cha-yuna"], `기록 ${log.data.messages.length}개`);
  }

  // 14·15·16. 이미지 429 처리 (모의 API) + 작업 결과 복구 + 취소
  let draftLook = null;
  {
    const ip = "10.0.0.11";
    seed(ip, baseState());
    const start = await call(ip, "POST", "/api/avatars", { style: "realistic", name: "시험", tagline: "카페 사장", gender: "여성", age: 25 });
    let job = null;
    for (let i = 0; i < 120 && start.data?.job; i++) {
      await sleep(1000);
      job = (await call(ip, "GET", `/api/avatars?job=${start.data.job}`)).data;
      if (job.state !== "running") break;
    }
    const stats = (await call(ip, "GET", "/api/image-stats")).data;
    draftLook = job?.look ?? null;
    check("14. 이미지 429 오류 → 줄 밖에서 백오프 후 재시도해 완료", job?.state === "done" && stats.recent.n429 >= 1, `작업 ${job?.state}, 429 ${stats.recent.n429}회, 평균 백오프 ${stats.recent.avgBackoffMs}ms`);
    check("16. 이미지 작업은 서버에 남아 페이지를 다시 열어도 결과 조회", Boolean(job?.url));
    const s2 = await call(ip, "POST", "/api/avatars", { style: "realistic", name: "취소", tagline: "시험", gender: "여성", age: 25 });
    await call(ip, "DELETE", `/api/avatars?job=${s2.data.job}`);
    const c = (await call(ip, "GET", `/api/avatars?job=${s2.data.job}`)).data;
    check("15. 이미지 작업 취소/실패 시 상태와 안내를 돌려줌", c.state === "cancelled" && Boolean(c.error), `${c.state}: ${c.error}`);
  }

  // 18. 외형 수치: 범위 밖 값(허리 45cm)도 자동 보정되어 저장 성공
  if (draftLook) {
    const ip = "10.0.0.12";
    seed(ip, baseState());
    const look = { ...draftLook, body: { ...draftLook.body, waistCm: 45, heightCm: 139 } };
    const r = await call(ip, "POST", "/api/characters", { ...heroineInput("허리시험"), look });
    check("18. 외형 자동 보정 수치가 서버 검증을 통과 (허리 45→50)", r.status === 201, `status ${r.status} ${r.data?.error ?? ""}`);
    const bad = await call(ip, "POST", "/api/characters", { ...heroineInput("한글오류"), look: { ...draftLook, body: { ...draftLook.body, bodyType: "없는체형" } } });
    check("18b. 외형 검증 오류는 한국어로 어떤 항목인지 안내", bad.status === 400 && /외형 값 오류/.test(bad.data?.error ?? ""), bad.data?.error);
  } else check("18. 외형 자동 보정 (앞 단계 실패로 건너뜀)", false);

  // 19. 동시 캐릭터 생성 시 데이터 무결성
  {
    const ip = "10.0.0.13";
    seed(ip, baseState());
    const before = userChars().length;
    const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => call(ip, "POST", "/api/characters", heroineInput(`동시생성${i}`))));
    const after = userChars();
    const made = rs.filter((r) => r.status === 201).map((r) => r.data.id);
    check("19. 동시에 8명 만들기 → 8명 모두 저장 (덮어쓰기 없음)", made.length === 8 && made.every((id) => after.some((c) => c.id === id)) && after.length === before + 8, `저장 ${after.length - before}/8`);
    const bak = existsSync(path.join(DATA, "characters.json.bak"));
    check("19b. 저장 전 정상 파일 백업", bak);
  }

  // 17. 기존 외형 기준 이미지 유지: 캐릭터 저장 시 look 파일이 생기고 identity 필드가 보존
  {
    const looks = existsSync(path.join(DATA, "looks")) ? readdirSync(path.join(DATA, "looks")) : [];
    check("17. 캐릭터 외형(look) 파일 저장 유지", looks.length > 0, `${looks.length}개`);
  }

  console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
  writeFileSync(path.join(DATA, "regression-result.txt"), results.join("\n") + `\n\n${pass} 통과 / ${fail} 실패\n`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
