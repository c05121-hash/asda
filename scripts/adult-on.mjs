#!/usr/bin/env node
// 테스트용: 계정에 19세 이상 확인을 켠다 (모텔 데이트·19+ 캐릭터가 열린다). 끄려면 --off
//   node scripts/adult-on.mjs <내 닉네임> [--off]
//   예) node scripts/adult-on.mjs 김계정
// 서버가 켜져 있어도 된다. 실행 뒤 브라우저를 새로 고치면 반영된다.
import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const off = args.includes("--off");
const [nickname] = args.filter((a) => !a.startsWith("--"));
if (!nickname) {
  console.error("사용법: node scripts/adult-on.mjs <내 닉네임> [--off]");
  process.exit(1);
}

const DIR = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "players");
const files = (await readdir(DIR).catch(() => [])).filter((f) => f.endsWith(".json"));
const seen = [];
let n = 0;
for (const f of files) {
  const file = path.join(DIR, f);
  const s = JSON.parse(await readFile(file, "utf8"));
  seen.push(s.profile?.nickname ?? "(프로필 없음)");
  if (s.profile?.nickname !== nickname) continue;
  s.adult = !off;
  const tmp = `${file}.adult.tmp`;
  await writeFile(tmp, JSON.stringify(s));
  await rename(tmp, file);
  console.log(`✔ ${f} (${nickname}) 19세 이상 확인 ${off ? "끔" : "켬"}`);
  n++;
}
if (!n) {
  console.error(`닉네임 '${nickname}' 플레이어가 없어요. 있는 닉네임: ${seen.join(", ") || "(없음)"}`);
  process.exit(1);
}
