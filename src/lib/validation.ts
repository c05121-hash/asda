import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);

export const characterInputSchema = z.object({
  // 모든 등장인물은 성인이어야 한다 (연애·셀카·19+ 기능이 있는 서비스)
  age: z.coerce.number().int().min(19, "등장인물은 만 19세 이상이어야 해요.").max(99).optional(),
  job: text(40).optional(),
  hobbies: z.array(text(20).min(1)).max(5).optional(),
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

export const profileSchema = z.object({
  nickname: text(20).min(1, "닉네임을 입력하세요."),
  age: z.coerce.number().int().min(19, "다락은 만 19세 이상만 이용할 수 있어요.").max(99),
  gender: z.enum(["남성", "여성", "기타", "밝히지 않음"]),
  job: text(40).default(""),
  hobbies: text(100).default(""),
  personality: text(200).default(""),
  appearance: text(200).default(""),
  intro: text(300).default(""),
});
