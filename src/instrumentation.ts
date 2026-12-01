export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { loadClock } = await import("./lib/clock");
    await loadClock();
  }
}
