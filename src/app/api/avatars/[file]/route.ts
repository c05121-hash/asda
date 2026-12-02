import { readAvatar } from "@/lib/avatar";

export async function GET(_req: Request, ctx: RouteContext<"/api/avatars/[file]">) {
  const { file } = await ctx.params;
  const bytes = await readAvatar(file);
  if (!bytes) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
