import { z } from "zod";
import { dmMember, getLog, getRooms, joinRoom, sayInRoom, type OcLog, type OcRoom } from "@/lib/openChat";
import { getPlayerId } from "@/lib/player";

type Ctx = { params: Promise<{ id: string }> };
const roomView = (room: OcRoom) => ({ id: room.id, title: room.title, topic: room.topic, emoji: room.emoji, count: room.members.length + 1, members: room.members.map((m) => ({ id: m.id, nick: m.nick, avatar: m.avatar })) });

// GET: 방 정보 + (참가했으면) 내 닉네임과 대화. 참가하지 않았으면 미리보기만
export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const playerId = await getPlayerId();
  const room = (await getRooms()).find((r) => r.id === id);
  if (!room) return Response.json({ error: "없는 방이에요." }, { status: 404 });
  const log: OcLog | null = await getLog(playerId, id);
  if (!log) return Response.json({ joined: false, room: roomView(room) });
  return Response.json({ joined: true, room: roomView(room), nick: log.nick, messages: log.messages, links: log.links ?? {} });
}

const schema = z.union([z.object({ join: z.literal(true) }), z.object({ dm: z.string().min(1).max(16) }), z.object({ text: z.string().trim().min(1).max(300) })]);
// POST: 참가하기 / 1:1 채팅 걸기 / 말하기
export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청을 확인하세요." }, { status: 400 });
  const playerId = await getPlayerId();
  const body = parsed.data;
  if ("join" in body) {
    const j = await joinRoom(playerId, id);
    return j ? Response.json({ ok: true }) : Response.json({ error: "없는 방이에요." }, { status: 404 });
  }
  if ("dm" in body) {
    try {
      const charId = await dmMember(playerId, id, body.dm);
      return charId ? Response.json({ charId }) : Response.json({ error: "1:1 채팅을 걸 수 없어요." }, { status: 404 });
    } catch (err) {
      console.error("[오픈채팅] 1:1 실패", err);
      return Response.json({ error: "1:1 채팅을 만들지 못했어요. 다시 해 주세요." }, { status: 502 });
    }
  }
  const log = await sayInRoom(playerId, id, body.text);
  if (!log) return Response.json({ error: "방에 먼저 참가해 주세요." }, { status: 404 });
  return Response.json({ messages: log.messages });
}
