// 시험용: 계정의 19세 이상 확인을 켜거나 끈다.
//   node scripts/adult-on.mjs <내 닉네임> [--off]
// 저장 전에 플레이어 파일을 .before-<시각>으로 백업한다.
import { findPlayer, savePlayer } from "./_players.mjs";

const [nickname, flag] = process.argv.slice(2);
if (!nickname) {
  console.log("사용법: node scripts/adult-on.mjs <내 닉네임> [--off]");
  process.exit(1);
}
const p = findPlayer(nickname);
p.s.adultOk = flag !== "--off";
savePlayer(p);
console.log(`${nickname}: 19세 이상 확인 ${p.s.adultOk ? "켬" : "끔"}`);
