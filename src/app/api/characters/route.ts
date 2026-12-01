import { ensureCreatorId } from "@/lib/creator";
import { createCharacter } from "@/lib/store";
import { characterInputSchema } from "@/lib/validation";

export async function POST(req: Request) {
  const parsed = characterInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." }, { status: 400 });
  }
  const creatorId = await ensureCreatorId();
  const c = await createCharacter(parsed.data, creatorId);
  return Response.json({ id: c.id }, { status: 201 });
}
