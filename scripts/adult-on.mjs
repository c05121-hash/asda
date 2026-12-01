// 시험용: 계정의 19세 이상 확인을 켜거나 끈다.
//   node scripts/adult-on.mjs <내 닉네임> [--off] [--all]   (--all: 같은 닉네임 계정 모두)
// 저장 전에 플레이어 파일을 .before-<시각>으로 백업한다.
import { findPlayer, findPlayers, savePlayer } from "./_players.mjs";

const [nickname, ...flags] = process.argv.slice(2);
const flag = flags.includes("--off") ? "--off" : "";
if (!nickname) {
  console.log("사용법: node scripts/adult-on.mjs <내 닉네임> [--off] [--all]");
  process.exit(1);
}
const list = flags.includes("--all") ? findPlayers(nickname) : [findPlayer(nickname)];
for (const p of list) {
  p.s.adultOk = flag !== "--off";
  savePlayer(p);
  console.log(`${nickname} (${p.id}): 19세 이상 확인 ${p.s.adultOk ? "켬" : "끔"}`);
}
