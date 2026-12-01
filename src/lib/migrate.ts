import "server-only";
import { unlink } from "node:fs/promises";
import path from "node:path";
import type { Character } from "./characters";
import { ensureIdentity, startIdentityJob } from "./identity";
import { defaultLook, getLook, loadLook, saveLook } from "./lookStore";
import { regenerateProfile } from "./photoPipeline";
import { generateFeed, getFeed } from "./social";
import { patchCharacter } from "./store";

// 예전 캐릭터를 새 이미지 시스템으로 옮긴다 (개발자 도구 전용).
// 이름·나이·성격·직업·취미·DM·관계·피드 데이터는 그대로 두고, 없는 외형·패션·촬영 성향·옷장을 채운다
// (기본 캐릭터는 ID 시드라 매번 같은 값). 이어서 기준 이미지, 프로필 사진, 피드를 원하는 단계만 다시 만든다.

// identityRedo: 기준 이미지가 이미 있어도 5장을 모두 새로 만든다 (기준 이미지 규칙을 바꾼 뒤)
export const MIGRATE_STEPS = ["look", "identity", "identityRedo", "profile", "feed"] as const;
export type MigrateStep = (typeof MIGRATE_STEPS)[number];

export type MigrateJob = {
  state: "running" | "done" | "error";
  steps: MigrateStep[];
  ids: string[];
  current?: string;
  log: string[];
  startedAt: string;
  finishedAt?: string;
};

const g = globalThis as unknown as { __darakMigrate?: MigrateJob };

export function migrateStatus() {
  return g.__darakMigrate ?? null;
}

async function migrateOne(c: Character, steps: MigrateStep[], log: (s: string) => void) {
  if (steps.includes("look")) {
    const saved = await loadLook(c);
    if (!saved) {
      await saveLook(c, c.creatorId === "system" ? defaultLook(c) : await getLook(c));
      log(`${c.name}: 외형 저장`);
    }
  }
  if (steps.includes("identity")) {
    await ensureIdentity(c);
    log(`${c.name}: 기준 이미지 완료`);
  }
  if (steps.includes("identityRedo")) {
    const job = startIdentityJob(c, { regenerate: true });
    while (job.state === "running") await new Promise((r) => setTimeout(r, 3000));
    log(`${c.name}: 기준 이미지 다시 만들기 ${job.state === "done" ? "완료" : "실패"}`);
  }
  if (steps.includes("profile")) {
    const { url, meta } = await regenerateProfile(c);
    if (c.creatorId !== "system") await patchCharacter(c.id, { imageUrl: url });
    log(`${c.name}: 프로필 사진 ${url} (QA ${meta.qa?.overall ?? "-"})`);
  }
  if (steps.includes("feed")) {
    const old = await getFeed(c);
    const feed = await generateFeed(c, { posts: 2, highlights: 0 });
    // 기본 캐릭터의 예전 피드 이미지는 레포에서 지운다 (새 피드가 만들어졌을 때만)
    if (c.creatorId === "system" && feed.posts.length) {
      const keep = new Set([...feed.posts.map((p) => p.image), ...feed.highlights.map((h) => h.image)]);
      for (const url of [...old.posts.map((p) => p.image), ...old.highlights.map((h) => h.image)]) {
        if (keep.has(url) || !new RegExp(`^/characters/${c.id}/[a-z0-9]+\\.webp$`).test(url)) continue;
        await unlink(path.join(process.cwd(), "public", url)).catch(() => {});
      }
    }
    log(`${c.name}: 피드 ${feed.posts.length}개 + 하이라이트 ${feed.highlights.length}개`);
  }
}

/** 백그라운드로 마이그레이션을 시작한다 (이미 돌고 있으면 그 상태) */
export function startMigration(chars: Character[], steps: MigrateStep[]): MigrateJob {
  const cur = g.__darakMigrate;
  if (cur?.state === "running") return cur;
  const job: MigrateJob = { state: "running", steps, ids: chars.map((c) => c.id), log: [], startedAt: new Date().toISOString() };
  g.__darakMigrate = job;
  const log = (s: string) => {
    job.log.push(`${new Date().toISOString().slice(11, 19)} ${s}`);
    console.log("[마이그레이션]", s);
  };
  (async () => {
    try {
      // 캐릭터끼리는 동시에 진행한다 (이미지 호출 수는 imageQueue가 제한)
      await Promise.all(
        chars.map(async (c) => {
          job.current = c.id;
          try {
            await migrateOne(c, steps, log);
          } catch (err) {
            log(`${c.name}: 실패 — ${err instanceof Error ? err.message : String(err)}`);
          }
        }),
      );
      job.state = "done";
    } catch {
      job.state = "error";
    } finally {
      job.current = undefined;
      job.finishedAt = new Date().toISOString();
    }
  })();
  return job;
}
