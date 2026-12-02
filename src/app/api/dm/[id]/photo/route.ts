import { ThinkingLevel } from "@google/genai";
import sharp from "sharp";
import { saveAvatar } from "@/lib/avatar";
import { normalizeImage } from "@/lib/face";
import { getGemini, getModel } from "@/lib/gemini";
import { getPlayerId } from "@/lib/player";
import { findCharacter } from "@/lib/store";

const MAX = 100 * 1024 * 1024;

// DM에서 내가 사진을 보낸다 (얼굴·일상 등). 저장하고, 상대가 사진 내용에 맞게 반응하도록 짧은 설명을 붙인다.
export async function POST(req: Request, ctx: RouteContext<"/api/dm/[id]">) {
  const { id } = await ctx.params;
  const playerId = await getPlayerId();
  if (!(await findCharacter(id, playerId))) return Response.json({ error: "상대를 찾을 수 없어요." }, { status: 404 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "사진을 골라 주세요." }, { status: 400 });
  if (!file.type.startsWith("image/")) return Response.json({ error: "사진만 보낼 수 있어요." }, { status: 415 });
  if (file.size > MAX) return Response.json({ error: "100MB 이하 사진만 보낼 수 있어요." }, { status: 413 });
  const img = await normalizeImage(Buffer.from(await file.arrayBuffer()));
  if (!img) return Response.json({ error: "이미지 파일만 보낼 수 있어요." }, { status: 400 });
  const url = await saveAvatar(img);

  // 상대가 '사진을 실제로 보고' 반응하도록 내용을 한 줄로 적어 둔다 (실패해도 사진은 보낸다)
  let note = "";
  try {
    const small = await sharp(img).resize(640, 640, { fit: "inside" }).jpeg({ quality: 80 }).toBuffer();
    const res = await getGemini().models.generateContent({
      model: getModel(),
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: "image/jpeg", data: small.toString("base64") } },
            { text: "메신저로 받은 사진이다. 무엇이 찍혔는지(보낸 사람의 셀카인지, 음식·풍경·물건인지, 장소·옷·표정·분위기) 한국어 한 문장으로 사실만 적어. 사람의 신원은 추측하지 마." },
          ],
        },
      ],
      config: { temperature: 0.2, maxOutputTokens: 512, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }, abortSignal: AbortSignal.timeout(30_000) },
    });
    note = (res.text ?? "").trim().slice(0, 200);
  } catch (err) {
    console.warn("DM 사진 설명 실패", err instanceof Error ? err.message : err);
  }
  return Response.json({ url, note }, { status: 201 });
}
