export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { loadClock } = await import("./lib/clock");
    await loadClock();
    // DM 답장 시각이 되면 화면을 보고 있든 말든 서버가 답장을 보낸다
    const { startReplyTicker } = await import("./lib/dmReply");
    startReplyTicker();
  }
}
