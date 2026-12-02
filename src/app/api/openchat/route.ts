import { connection } from "next/server";
import { z } from "zod";
import { createRoom, getRooms, joinedRooms, MORE_TOPICS } from "@/lib/openChat";
import { getPlayerId } from "@/lib/player";

// 오픈채팅방 목록 (인원 = 멤버 + 나, 참가 여부) / 방 만들기
export async function GET() {
  await connection();
  try {
    const playerId = await getPlayerId();
    const rooms = await getRooms();
    const joined = await joinedRooms(playerId, rooms.map((r) => r.id));
    return Response.json({
      rooms: rooms.map((r) => ({ id: r.id, title: r.title, topic: r.topic, emoji: r.emoji, count: r.members.length + 1, joined: joined.has(r.id), mine: r.createdBy === playerId })),
      ideas: MORE_TOPICS,
    });
  } catch (err) {
    console.error("[오픈채팅] 방 목록 실패", err);
    return Response.json({ error: "오픈채팅방을 불러오지 못했어요. 잠시 후 다시 해 주세요." }, { status: 502 });
  }
}

const schema = z.object({ title: z.string().trim().min(2, "방 제목을 적어 주세요.").max(30), topic: z.string().trim().min(2, "주제를 적어 주세요.").max(60) });
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "입력을 확인하세요." }, { status: 400 });
  try {
    const room = await createRoom(await getPlayerId(), parsed.data.title, parsed.data.topic);
    return Response.json({ id: room.id }, { status: 201 });
  } catch (err) {
    console.error("[오픈채팅] 방 만들기 실패", err);
    return Response.json({ error: "방을 만들지 못했어요. 다시 해 주세요." }, { status: 502 });
  }
}
