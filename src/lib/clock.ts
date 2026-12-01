import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { dayOffset, setDayOffset } from "./events";

const FILE = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "clock.json");
const g = globalThis as unknown as { __darakClockLoaded?: boolean };

/** 저장된 '넘긴 날 수'를 한 번 읽어 온다 */
export async function loadClock() {
  if (g.__darakClockLoaded) return;
  try {
    const j = JSON.parse(await fs.readFile(FILE, "utf8"));
    setDayOffset(Number(j.offsetDays) || 0);
  } catch {
    setDayOffset(0);
  }
  g.__darakClockLoaded = true;
}

/** 하루를 넘긴다 */
export async function advanceDay() {
  await loadClock();
  const next = dayOffset() + 1;
  setDayOffset(next);
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify({ offsetDays: next }));
  return next;
}
