// Nino (N4): call the tick route every five seconds.
// Run: npm run watcher        (APP_URL decides which server it pings)
const url = `${process.env.APP_URL ?? "http://localhost:3000"}/api/watcher/tick`;
const EVERY_MS = 5000;

let running = false;

async function ping() {
  if (running) return; // never overlap: a slow tick finishes first
  running = true;
  const time = new Date().toLocaleTimeString();
  try {
    const res = await fetch(url, { method: "POST" });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      console.error(time, `HTTP ${res.status}`, body);
    } else if (body.fired > 0) {
      console.log(time, `checked ${body.checked}, fired ${body.fired}`, body.results);
    } else {
      console.log(time, `checked ${body.checked}, nothing to buy`);
    }
  } catch (err) {
    console.error(time, "tick failed:", err instanceof Error ? err.message : err);
  } finally {
    running = false;
  }
}

console.log(`watcher: pinging ${url} every ${EVERY_MS / 1000} s (Ctrl+C to stop)`);
ping();
setInterval(ping, EVERY_MS);
