import { appendDmLog, inboxToMessages } from "@/lib/dmLog";
import { getPlayerId, updatePlayer } from "@/lib/player";

// 서버가 대신 받아 둔 DM(답장, 선디엠, 스토리 답장, 사진 등)을 꺼낸다.
// 꺼내기 전에 서버 DM 기록에 먼저 남긴다: 응답이 브라우저에 닿지 못해도(연결 끊김·저장 실패) 다음에 대화방을 열 때 기록에서 다시 붙는다.
// 대화방을 열었으니 이 사람이 보낸 DM 알림도 읽음으로 바꾼다.
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const playerId = await getPlayerId();
  const msgs = await updatePlayer(playerId, async (s) => {
    const m = (s.inbox[id] ?? []).map((item, i) => ({ ...item, id: (item as { id?: string }).id ?? `${item.reply ? "rp" : "ib"}-${item.at}-${i}` }));
    if (m.length) {
      // 기록에 못 남기면 받은 편지함에서 지우지 않는다 (다음에 다시)
      try {
        await appendDmLog(playerId, id, m.flatMap((item) => inboxToMessages(item)));
      } catch (err) {
        console.error("DM 기록 저장 실패: 받은 편지함은 그대로 둔다", err);
        return m;
      }
      delete s.inbox[id];
    }
    for (const n of s.notifications) if (n.charId === id && n.kind === "dm") n.read = true;
    return m;
  });
  return Response.json({ messages: msgs });
}
