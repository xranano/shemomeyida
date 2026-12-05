// Nino (N4): call the tick route every five seconds.
// Run: npm run watcher
const url = `${process.env.APP_URL ?? "http://localhost:3000"}/api/watcher/tick`;

setInterval(async () => {
  try {
    const res = await fetch(url, { method: "POST" });
    console.log(new Date().toISOString(), await res.json());
  } catch (err) {
    console.error("tick failed", err);
  }
}, 5000);
