// 시험용: 바람·이별 상태를 되돌린다.
//   node scripts/forgive.mjs <내 닉네임> <캐릭터 이름> [--max-all]
// - 평판 70, 바람 횟수(flirts) 초기화, 바람·이별 알림 삭제 (대화에 붙던 '바람 소문' 설정이 빠진다)
// - 그 캐릭터: 맞팔·연인·호감도 80 이상, 이별 DM(받은 편지함·서버 DM 기록)과 이별 기록 삭제
// - --max-all: 만난 적 있는 모든 사람의 호감도 100
// - 마지막에 브라우저 DM 기록에서 이별 대화를 지우는 콘솔 코드를 출력한다
// 저장 전에 플레이어 파일을 .before-<시각>으로 백업한다.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DATA, findCharacterId, findPlayer, savePlayer } from "./_players.mjs";

const [nickname, charName, ...flags] = process.argv.slice(2);
if (!nickname || !charName) {
  console.log("사용법: node scripts/forgive.mjs <내 닉네임> <캐릭터 이름> [--max-all]");
  process.exit(1);
}
const maxAll = flags.includes("--max-all");
const BREAKUP_RE = /그만하자|연락하지 마|헤어지|바람|다 알았어|다 봤어/;

const p = findPlayer(nickname);
const cid = findCharacterId(charName);
const s = p.s;

s.reputation = 70;
s.flirts = {};
s.notifications = (s.notifications ?? []).filter((n) => !(n.kind === "caught" || n.kind === "breakup" || /바람|헤어졌|평판이/.test(n.text)));

s.follows ??= {};
s.follows[cid] = { status: "mutual", since: Date.now() };
s.partners = [...new Set([...(s.partners ?? []), cid])];
s.affinity ??= {};
s.affinity[cid] = Math.max(80, s.affinity[cid] ?? 0);
if (s.breakups) delete s.breakups[cid];
if (s.inbox?.[cid]) s.inbox[cid] = s.inbox[cid].filter((m) => !BREAKUP_RE.test(m.text ?? ""));
if (s.replyPlans?.[cid]) delete s.replyPlans[cid];

if (maxAll) for (const id of Object.keys(s.follows)) s.affinity[id] = 100;

savePlayer(p);

// 서버 DM 기록에서도 이별 대화를 뺀다
const log = path.join(DATA, "dmlog", p.id, `${cid}.json`);
let removed = 0;
if (existsSync(log)) {
  const j = JSON.parse(readFileSync(log, "utf8"));
  const before = j.messages.length;
  j.messages = j.messages.filter((m) => !(m.role === "model" && BREAKUP_RE.test(m.content)));
  removed = before - j.messages.length;
  writeFileSync(log, JSON.stringify(j));
}

console.log(`완료: ${nickname} ↔ ${charName}(${cid}) — 평판 70, 맞팔·연인, 호감도 ${s.affinity[cid]}${maxAll ? ", 모든 호감도 100" : ""}. 서버 DM 기록에서 ${removed}개 삭제.`);
console.log("\n브라우저 DM 기록에서도 이별 대화를 지우려면, 게임 화면에서 개발자 도구 콘솔(F12)에 아래 한 줄을 붙여 넣으세요:\n");
console.log(
  `(k=>{const l=JSON.parse(localStorage.getItem(k)||"[]");localStorage.setItem(k,JSON.stringify(l.filter(m=>!(m.role==="model"&&/${BREAKUP_RE.source}/.test(m.content)))));location.reload()})("darak:dm:${cid}")`,
);
