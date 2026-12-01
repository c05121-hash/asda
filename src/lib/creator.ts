import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";

// 로그인 전 임시 신원: 브라우저마다 하나씩 발급하는 익명 ID 쿠키.
// 로그인이 붙으면 Supabase 사용자 ID로 바뀐다.
const COOKIE = "darak_uid";

export async function getCreatorId(): Promise<string | null> {
  return (await cookies()).get(COOKIE)?.value ?? null;
}

/** Route Handler에서만 호출 (쿠키를 쓸 수 있는 곳) */
export async function ensureCreatorId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(COOKIE)?.value;
  if (existing) return existing;
  const id = randomUUID();
  jar.set(COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
  return id;
}
