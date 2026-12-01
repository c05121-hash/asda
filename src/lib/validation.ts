import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);

export const characterInputSchema = z.object({
  name: text(30).min(1, "이름을 입력하세요."),
  tagline: text(60).min(1, "한 줄 소개를 입력하세요."),
  description: text(1000).default(""),
  personality: text(1000).default(""),
  speechStyle: text(500).default(""),
  scenario: text(1000).default(""),
  greeting: text(1000).min(1, "첫 인사를 입력하세요."),
  exampleDialogues: text(2000).default(""),
  tags: z.array(text(12).min(1)).max(5).default([]),
  visibility: z.enum(["public", "private"]).default("public"),
  isAdult: z.boolean().default(false),
  // 이미지는 /api/avatars로 생성된 것만 허용
  imageUrl: z
    .string()
    .regex(/^\/api\/avatars\/[a-f0-9-]{36}\.webp$/)
    .nullable()
    .default(null),
  imageStyle: z.enum(["anime", "realistic"]).default("anime"),
});
