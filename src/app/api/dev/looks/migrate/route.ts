import { connection } from "next/server";
import { z } from "zod";
import { isDevTools } from "@/lib/devtools";
import { MIGRATE_STEPS, migrateStatus, startMigration } from "@/lib/migrate";
import { listAllCharacters } from "@/lib/store";

// 개발자 전용: 예전 캐릭터를 새 이미지 시스템으로 옮긴다.
//   POST {"ids"?: [...], "builtinOnly"?: true, "steps": ["look","identity","profile","feed"]}
//   GET  → 진행 상태와 로그
export async function GET() {
  await connection();
  if (!isDevTools()) return new Response(null, { status: 404 });
  return Response.json({ job: migrateStatus() }, { headers: { "Cache-Control": "no-store" } });
}

const schema = z.object({
  ids: z.array(z.string().min(1).max(64)).max(50).optional(),
  builtinOnly: z.boolean().default(false),
  steps: z.array(z.enum(MIGRATE_STEPS)).min(1).default(["look"]),
});

export async function POST(req: Request) {
  if (!isDevTools()) return new Response(null, { status: 404 });
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const { ids, builtinOnly, steps } = parsed.data;
  const all = await listAllCharacters();
  const chars = all.filter((c) => (!ids || ids.includes(c.id)) && (!builtinOnly || c.creatorId === "system"));
  if (!chars.length) return Response.json({ error: "대상 캐릭터가 없어요." }, { status: 404 });
  return Response.json({ job: startMigration(chars, steps) }, { status: 202 });
}
