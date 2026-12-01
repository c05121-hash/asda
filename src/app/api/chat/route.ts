import { HarmBlockThreshold, HarmCategory, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import { getCreatorId } from "@/lib/creator";
import { findCharacter } from "@/lib/store";
import { getGemini, getModel } from "@/lib/gemini";
import { buildSystemInstruction } from "@/lib/prompt";

const MAX_HISTORY = 40;

const bodySchema = z.object({
  characterId: z.string().min(1).max(64),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "model"]),
        content: z.string().min(1).max(4000),
      }),
    )
    .min(1)
    .max(500),
});

// 성인 캐릭터는 성적 표현 필터를 끈다. 위험 행위(DANGEROUS_CONTENT)는 항상 기본 차단 유지.
// Google의 정책상 끌 수 없는 필터(아동 안전 등)는 이 설정과 관계없이 동작한다.
function safetyFor(isAdult: boolean) {
  const relaxed = isAdult ? HarmBlockThreshold.OFF : HarmBlockThreshold.BLOCK_ONLY_HIGH;
  return [
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: isAdult ? HarmBlockThreshold.OFF : HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: relaxed },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
  ];
}

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }
  const { characterId, messages } = parsed.data;

  const character = await findCharacter(characterId, await getCreatorId());
  if (!character) {
    return Response.json({ error: "캐릭터를 찾을 수 없습니다." }, { status: 404 });
  }
  const last = messages[messages.length - 1];
  // 샘플 단계: 사용자별 메시지 한도 없음. 한 번에 보내는 글자 수만 제한.
  if (last.role !== "user" || last.content.length > 2000) {
    return Response.json({ error: "메시지는 2,000자까지 보낼 수 있습니다." }, { status: 400 });
  }

  // TODO(3단계): 오래된 메시지는 요약으로 대체
  const history = messages.slice(-MAX_HISTORY);
  const contents = [
    { role: "model" as const, parts: [{ text: character.greeting }] },
    ...history.map((m) => ({ role: m.role, parts: [{ text: m.content }] })),
  ];

  let stream: AsyncGenerator<{ text?: string }>;
  try {
    stream = await getGemini().models.generateContentStream({
      model: getModel(),
      contents,
      config: {
        systemInstruction: buildSystemInstruction(character),
        temperature: 0.9,
        // 캐릭터 대화는 빠른 응답이 중요해서 생각(thinking)을 최소로 둔다
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        maxOutputTokens: 2048,
        abortSignal: req.signal,
        safetySettings: safetyFor(character.isAdult),
      },
    });
  } catch (err) {
    console.error("Gemini 호출 실패", err);
    const status = (err as { status?: number }).status === 429 ? 429 : 502;
    const error =
      status === 429
        ? "지금 대화 요청이 많아요. 잠시 후 다시 보내 주세요."
        : "캐릭터가 답하지 못했어요. 잠시 후 다시 보내 주세요.";
    return Response.json({ error }, { status });
  }

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of stream) {
          if (chunk.text) controller.enqueue(encoder.encode(chunk.text));
        }
      } catch (err) {
        if (!req.signal.aborted) console.error("스트리밍 중단", err);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
