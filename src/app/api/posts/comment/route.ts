import { randomUUID } from "node:crypto";
import { Type } from "@google/genai";
import { z } from "zod";
import { getGemini, getModel } from "@/lib/gemini";
import { clampAffinity, describeProfile, getPlayerId, loadPlayer, updatePlayer } from "@/lib/player";
import { compatFor } from "@/lib/sim";
import { getFeed } from "@/lib/social";
import { findCharacter } from "@/lib/store";

const schema = z.object({
  key: z.string().regex(/^[\w.-]+\/[\w.-]+$/).max(80),
  text: z.string().trim().min(1, "댓글을 입력하세요.").max(300),
});

const replySchema = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING, nullable: true },
    affinity: { type: Type.INTEGER },
  },
  required: ["reply", "affinity"],
};

/** 댓글 달기. 캐릭터 게시물이면 그 사람이 성격·관계에 맞게 답글을 달거나 무시한다. */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "댓글을 확인하세요." }, { status: 400 });
  const { key, text } = parsed.data;
  const playerId = await getPlayerId();
  const [charId, postId] = key.split("/");
  const mine = { id: randomUUID().slice(0, 8), by: "me", text, at: Date.now() };

  let reply: { id: string; by: string; text: string; at: number } | null = null;
  let delta = 0;
  if (charId !== "me") {
    const c = await findCharacter(charId, playerId);
    const post = c ? (await getFeed(c)).posts.find((p) => p.id === postId) : null;
    if (!c || !post) return Response.json({ error: "게시물을 찾을 수 없어요." }, { status: 404 });
    const s = await loadPlayer(playerId);
    // 댓글은 맞팔인 사람만 달 수 있다
    if (s.follows[charId]?.status !== "mutual" && !s.partners.includes(charId)) {
      return Response.json({ error: "맞팔인 사람의 게시물에만 댓글을 달 수 있어요." }, { status: 403 });
    }
    const compat = compatFor(c, s);
    const status = s.follows[charId]?.status ?? "모르는 사이";
    const aff = s.affinity[charId] ?? 0;
    try {
      const res = await getGemini().models.generateContent({
        model: getModel(),
        contents: `너는 SNS 계정 주인 ${c.name}(${c.age ?? ""}세, ${c.job ?? ""}). 성격: ${c.personality}\n말투: ${c.speechStyle}
내 게시물: "${post.caption}"
댓글 단 사람: ${describeProfile(s.profile).replace(/\n/g, ", ")}
관계: ${status}, 호감도 ${aff}/100, ${compat.romance ? `나와 수준이 ${compat.score >= 60 ? "잘 맞는 편" : compat.score >= 45 ? "애매함" : "안 맞음"}` : "친구로 보는 사람"}
댓글: "${text}"
실제 인스타 댓글처럼 답글을 한 줄로 써. 모르는 사이거나 별로면 짧게 하트만 누르는 느낌으로 답하지 않아도 돼(reply null). 무례하면 무시.
affinity: 이 댓글로 바뀐 호감도 -3~+2 (모르는 사이면 0 또는 1).`,
        config: { responseMimeType: "application/json", responseSchema: replySchema, temperature: 0.9 },
      });
      const d = JSON.parse(res.text ?? "{}");
      if (typeof d.reply === "string" && d.reply.trim()) {
        // 답글은 바로 달리지 않는다: 사이가 가까울수록 빨리 (몇 분 ~ 몇 시간 뒤)
        const minutes = aff >= 60 ? 1 + Math.random() * 15 : aff >= 30 ? 5 + Math.random() * 60 : 20 + Math.random() * 180;
        reply = { id: randomUUID().slice(0, 8), by: charId, text: d.reply.trim().slice(0, 200), at: Date.now() + Math.round(minutes * 60_000) };
      }
      delta = Math.max(-3, Math.min(2, Math.round(Number(d.affinity) || 0)));
    } catch (err) {
      console.error("댓글 답글 실패", err);
    }
  }

  const comments = await updatePlayer(playerId, (s) => {
    const list = (s.comments[key] ??= []);
    list.push(mine);
    if (reply) (s.pending ??= []).push({ at: reply.at, kind: "commentReply", charId, key, text: reply.text });
    if (delta && charId !== "me" && s.follows[charId]) s.affinity[charId] = clampAffinity((s.affinity[charId] ?? 0) + delta);
    return list;
  });
  return Response.json({ comments, delta });
}
