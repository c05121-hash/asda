// 시험용 스크립트 공통: 닉네임으로 플레이어 파일을, 이름으로 캐릭터를 찾는다.
// 서버가 켜져 있어도 쓸 수 있지만, 같은 플레이어가 그 순간 게임을 하고 있으면 덮어쓸 수 있으니 잠깐 멈춘 뒤에 쓰는 게 안전하다.
import { copyFileSync, existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export const DATA = path.resolve(process.env.DATA_DIR || ".data");

/** 같은 닉네임 플레이어 모두 (IP가 바뀌면 계정이 여러 개 생길 수 있다) */
export function findPlayers(nickname) {
  try {
    return [findPlayer(nickname)];
  } catch (e) {
    if (!/명이에요/.test(String(e.message))) throw e;
  }
  const dir = path.join(DATA, "players");
  return readdirSync(dir)
    .filter((f) => /^[0-9a-f]{20}\.json$/.test(f))
    .map((f) => ({ file: path.join(dir, f), id: f.slice(0, -5), s: JSON.parse(readFileSync(path.join(dir, f), "utf8")) }))
    .filter((x) => x.s.profile?.nickname === nickname);
}

export function findPlayer(nickname) {
  const dir = path.join(DATA, "players");
  const hits = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      try {
        return { file: path.join(dir, f), id: f.slice(0, -5), s: JSON.parse(readFileSync(path.join(dir, f), "utf8")) };
      } catch {
        return null;
      }
    })
    .filter((x) => x && x.s.profile?.nickname === nickname);
  if (!hits.length) throw new Error(`닉네임 '${nickname}'인 플레이어가 없어요.`);
  if (hits.length > 1) throw new Error(`닉네임 '${nickname}'인 플레이어가 ${hits.length}명이에요: ${hits.map((h) => h.id).join(", ")}`);
  return hits[0];
}

/** 저장 전에 백업(.before-<시각>)을 남기고 원자적으로 저장 */
export function savePlayer(p) {
  copyFileSync(p.file, `${p.file}.before-${Date.now()}`);
  const tmp = `${p.file}.script.tmp`;
  writeFileSync(tmp, JSON.stringify(p.s));
  renameSync(tmp, p.file);
}

/** 이름 → 캐릭터 ID (기본 캐릭터 + 사용자가 만든 캐릭터) */
export function findCharacterId(name) {
  const src = readFileSync(path.resolve("src/lib/characters.ts"), "utf8");
  const builtin = [...src.matchAll(/id: "([a-z0-9-]+)",[\s\S]*?name: "([^"]+)"/g)].map((m) => ({ id: m[1], name: m[2] }));
  const file = path.join(DATA, "characters.json");
  const user = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).map((c) => ({ id: c.id, name: c.name })) : [];
  const hits = [...builtin, ...user].filter((c) => c.name === name);
  if (!hits.length) throw new Error(`이름이 '${name}'인 캐릭터가 없어요.`);
  if (hits.length > 1) console.warn(`이름이 '${name}'인 캐릭터가 ${hits.length}명이라 첫 번째(${hits[0].id})를 써요.`);
  return hits[0].id;
}
