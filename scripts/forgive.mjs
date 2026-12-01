#!/usr/bin/env node
// 테스트용: 바람 소문을 없애고, 헤어진 상대가 바람을 잊고 다시 연인이 되게 한다.
//   node scripts/forgive.mjs <내 닉네임> <상대 이름>
//   예) node scripts/forgive.mjs 김계정 박나영
//   --max-all 을 붙이면 만난 적 있는 모든 사람의 호감도를 100으로 채운다
//   예) node scripts/forgive.mjs 김계정 박나영 --max-all
// 서버(npm run dev / npm start)가 켜져 있어도 된다. 실행 뒤 브라우저를 새로 고치면 반영된다.
// DM 기록은 브라우저에 있으므로, 마지막에 출력되는 한 줄을 브라우저 콘솔에 붙여 넣어 지운다.
import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const maxAll = args.includes("--max-all");
const [nickname, partnerName] = args.filter((a) => !a.startsWith("--"));
if (!nickname || !partnerName) {
  console.error("사용법: node scripts/forgive.mjs <내 닉네임> <상대 이름> [--max-all]");
  process.exit(1);
}

const DATA = process.env.DATA_DIR || path.join(process.cwd(), ".data");
const PLAYERS = path.join(DATA, "players");
const readJson = async (f, d) => {
  try {
    return JSON.parse(await readFile(f, "utf8"));
  } catch {
    return d;
  }
};

// 상대 캐릭터 찾기: 사용자·AI가 만든 캐릭터(.data/characters.json) + 기본 캐릭터(src/lib/characters.ts)
const userChars = await readJson(path.join(DATA, "characters.json"), []);
let charId = userChars.find((c) => c.name === partnerName)?.id;
if (!charId) {
  const src = await readFile(path.join(process.cwd(), "src/lib/characters.ts"), "utf8").catch(() => "");
  const m = src.match(new RegExp(`id: "([^"]+)",[\\s\\S]{0,300}?name: "${partnerName}"`));
  charId = m?.[1];
}
if (!charId) {
  console.error(`'${partnerName}' 캐릭터를 못 찾았어요. 있는 이름: ${userChars.map((c) => c.name).join(", ") || "(없음)"}`);
  process.exit(1);
}

// 플레이어 찾기 (닉네임)
const files = (await readdir(PLAYERS).catch(() => [])).filter((f) => f.endsWith(".json"));
const players = await Promise.all(files.map(async (f) => ({ file: path.join(PLAYERS, f), s: await readJson(path.join(PLAYERS, f), null) })));
const hits = players.filter((p) => p.s?.profile?.nickname === nickname);
if (!hits.length) {
  console.error(`닉네임 '${nickname}' 플레이어가 없어요. 있는 닉네임: ${players.map((p) => p.s?.profile?.nickname ?? "(프로필 없음)").join(", ") || "(없음)"}`);
  process.exit(1);
}

const isAboutCheating = (t = "") => /바람|소문|평판|그만하자|연락하지 마|헤어졌|헤어지자/.test(t);

for (const { file, s } of hits) {
  const before = { reputation: s.reputation, affinity: s.affinity?.[charId], partner: s.partners?.includes(charId) };

  // 1) 주위 사람들은 모른다: 평판 회복, 바람 횟수 초기화 → 대화 프롬프트의 [소문] 문구가 빠진다
  s.reputation = Math.max(s.reputation ?? 70, 70);
  s.flirts = {};
  s.notifications = (s.notifications ?? []).filter((n) => !(n.kind === "caught" || n.kind === "breakup" || (n.kind === "info" && isAboutCheating(n.text))));

  // 2) 상대는 바람을 잊고 다시 연인이 된다
  s.partners = [...new Set([...(s.partners ?? []), charId])];
  s.follows = { ...(s.follows ?? {}), [charId]: { status: "mutual", since: s.follows?.[charId]?.since ?? Date.now() } };
  s.affinity = { ...(s.affinity ?? {}), [charId]: Math.max(s.affinity?.[charId] ?? 0, 80) };
  if (s.breakups) delete s.breakups[charId];
  if (s.inbox?.[charId]) {
    s.inbox[charId] = s.inbox[charId].filter((m) => !isAboutCheating(m.text));
    if (!s.inbox[charId].length) delete s.inbox[charId];
  }
  if (s.pending) s.pending = s.pending.filter((p) => !(p.charId === charId && isAboutCheating(p.text)));
  if (s.memories?.[charId] && isAboutCheating(s.memories[charId])) delete s.memories[charId];

  // 3) (선택) 모든 사람 호감도 100
  if (maxAll) {
    const ids = new Set([...Object.keys(s.follows ?? {}), ...Object.keys(s.affinity ?? {})]);
    for (const id of ids) s.affinity[id] = 100;
    console.log(`  호감도 100으로 채움: ${ids.size}명`);
  }

  const tmp = `${file}.forgive.tmp`;
  await writeFile(tmp, JSON.stringify(s));
  await rename(tmp, file);
  console.log(`✔ ${path.basename(file)} (${nickname})`);
  console.log(`  평판 ${before.reputation} → ${s.reputation}`);
  console.log(`  ${partnerName} 호감도 ${before.affinity ?? "-"} → ${s.affinity[charId]}, 연인 ${before.partner ? "그대로" : "복구"}`);
}

// 4) 브라우저의 DM 기록에서 바람·이별 이야기 이후를 지운다
const key = `darak:dm:${charId}`;
console.log(`
브라우저에서 게임 탭을 열고 개발자 도구 콘솔(F12 → Console)에 아래 한 줄을 붙여 넣은 뒤 새로 고침하세요.
(${partnerName}과의 DM에서 바람·이별 이야기가 처음 나온 메시지부터 끝까지 지워요. 그 전 대화는 남아요.)

(()=>{const k=${JSON.stringify(key)},l=JSON.parse(localStorage.getItem(k)||"[]"),i=l.findIndex(m=>/바람|그만하자|연락하지 마|헤어지/.test(m.content||""));localStorage.setItem(k,JSON.stringify(i<0?l:l.slice(0,i)));console.log("DM", l.length, "→", i<0?l.length:i)})()
`);
