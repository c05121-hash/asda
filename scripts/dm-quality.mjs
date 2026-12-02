// 실제 한국인 대화 품질 비교 (E-2). 같은 메시지를 여러 NPC에, 같은 NPC를 여러 관계 단계로 보내 답장을 모은다.
// 시험 서버(별도 DATA_DIR)에서 실제 답장 엔진(/api/chat)을 쓴다. 이미지는 만들지 않는다 (사진 메타만 표시).
//   node scripts/dm-quality.mjs [http://localhost:3100] [.data-test] [출력.md]
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE = process.argv[2] || "http://localhost:3100";
const DATA = path.resolve(process.argv[3] || ".data-test");
const OUT = process.argv[4] || path.join(DATA, "dm-quality.md");
const SALT = process.env.PLAYER_ID_SALT || "darak-dev";
const pid = (ip) => createHash("sha256").update(`${SALT}:${ip}`).digest("hex").slice(0, 20);

const MESSAGES = ["머해", "엉?", "모라고?", "너 머라능거야", "댓어", "갠차나?", "나 지금 집에잇어", "오늘 머햇어", "너 나보고싶냐", "아개피곤해", "너 오늘 머입엇어", "셀카보내줘", "너왜케늦엇어", "아 진짜 개웃김", "잠만 나씻고올게", "오늘시간됨?", "너네집갈까", "미안하다고"];
const NPCS = ["cha-yuna", "seo-dain", "kang-yerin", "yoon-sohee"];
const STAGE_MSGS = ["머해", "너 오늘 좀 귀엽다", "너네집갈까", "미안하다니까"];
const STAGES = [
  { name: "초면 (맞팔 아님)", follow: null, affinity: 8 },
  { name: "조금 친해진 상태", follow: "mutual", affinity: 30 },
  { name: "반말을 시작한 상태", follow: "mutual", affinity: 50 },
  { name: "친한 이성 친구", follow: "mutual", affinity: 62, romanceOff: true },
  { name: "서로 호감", follow: "mutual", affinity: 75 },
  { name: "연인", follow: "mutual", affinity: 90, partner: true },
  { name: "갈등 상황", follow: "mutual", affinity: 10 },
];

function seed(ip, { follow, affinity, partner }, charId) {
  mkdirSync(path.join(DATA, "players"), { recursive: true });
  const s = {
    profile: { nickname: "민준", age: 24, gender: "남성", job: "대학생", hobbies: "게임, 헬스", personality: "장난스러움", appearance: "", interestedIn: "여성" },
    follows: follow ? { [charId]: { status: follow, since: Date.now() - 86400000 * 5 } } : {},
    affinity: { [charId]: affinity },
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
    partners: partner ? [charId] : [],
    reputation: 100,
    flirts: {},
    money: 100,
    job: null,
    investments: [],
    bookings: [],
    donated: 0,
    lastChat: {},
    lastPing: {},
    postLikes: {},
    saved: [],
    comments: {},
  };
  writeFileSync(path.join(DATA, "players", `${pid(ip)}.json`), JSON.stringify(s));
}

async function ask(ip, charId, text) {
  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "cf-connecting-ip": ip, "Content-Type": "application/json" },
    body: JSON.stringify({ characterId: charId, messages: [{ role: "user", content: text }], requestId: `${ip}-${charId}-${text}-${Date.now()}` }),
  });
  if (!res.ok) return `(오류 ${res.status})`;
  const lines = (await res.text()).trim().split("\n");
  for (const l of lines.reverse()) {
    try {
      const j = JSON.parse(l);
      if (j.done) return j.ignored ? "(읽씹)" : `${j.text.split(/\n\s*\n/).join(" / ")}${j.photo ? ` [사진:${j.photo.kind}]` : ""}`;
      if (j.error) return `(끊김: ${j.error})`;
    } catch {}
  }
  return "(응답 없음)";
}

async function main() {
  const out = ["# DM 대화 품질 비교", "", `시험 서버 ${BASE} · ${new Date().toISOString()}`, ""];
  // 1) 같은 메시지 → 여러 NPC (같은 관계: 맞팔, 호감 55)
  out.push("## 같은 메시지, 다른 NPC (맞팔·호감 55)", "", `| 메시지 | ${NPCS.join(" | ")} |`, `|---|${NPCS.map(() => "---").join("|")}|`);
  const answers = {};
  await Promise.all(
    NPCS.map(async (c, ci) => {
      for (const [mi, m] of MESSAGES.entries()) {
        const ip = `10.7.${ci}.${mi}`;
        seed(ip, { follow: "mutual", affinity: 55 }, c);
        (answers[m] ??= {})[c] = await ask(ip, c, m);
      }
    }),
  );
  for (const m of MESSAGES) out.push(`| ${m} | ${NPCS.map((c) => (answers[m][c] ?? "").replace(/\|/g, "/")).join(" | ")} |`);
  // 2) 같은 NPC, 관계 단계별
  const npc = "cha-yuna";
  out.push("", `## 같은 NPC(${npc}), 관계 단계별`, "", `| 관계 | ${STAGE_MSGS.join(" | ")} |`, `|---|${STAGE_MSGS.map(() => "---").join("|")}|`);
  for (const [si, st] of STAGES.entries()) {
    const row = [];
    for (const [mi, m] of STAGE_MSGS.entries()) {
      const ip = `10.8.${si}.${mi}`;
      seed(ip, st, npc);
      row.push((await ask(ip, npc, m)).replace(/\|/g, "/"));
    }
    out.push(`| ${st.name} | ${row.join(" | ")} |`);
  }
  writeFileSync(OUT, out.join("\n"));
  console.log(out.join("\n"));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
