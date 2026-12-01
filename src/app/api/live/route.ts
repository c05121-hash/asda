import { connection } from "next/server";
import { onPlayer } from "@/lib/live";
import { getPlayerId } from "@/lib/player";

// 실시간 연결 (Server-Sent Events): 내 상태가 저장되는 순간 "change"를 보낸다. 화면은 그때 바로 새로 받아 온다.
export async function GET(req: Request) {
  await connection();
  const playerId = await getPlayerId();
  const enc = new TextEncoder();
  let off = () => {};
  let ping: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (s: string) => {
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          cleanup();
        }
      };
      // 짧은 시간에 여러 번 저장돼도 한 번에 묶어 보낸다 (50ms)
      let timer: ReturnType<typeof setTimeout> | null = null;
      off = onPlayer(playerId, () => {
        if (timer) return;
        timer = setTimeout(() => {
          timer = null;
          send(`event: change\ndata: ${Date.now()}\n\n`);
        }, 50);
      });
      send(`retry: 2000\nevent: ready\ndata: ok\n\n`);
      // 연결 유지 (프록시가 끊지 않게)
      ping = setInterval(() => send(`: ping\n\n`), 15_000);
      const cleanup = () => {
        off();
        if (ping) clearInterval(ping);
        try {
          controller.close();
        } catch {}
      };
      req.signal.addEventListener("abort", cleanup);
    },
    cancel() {
      off();
      if (ping) clearInterval(ping);
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
