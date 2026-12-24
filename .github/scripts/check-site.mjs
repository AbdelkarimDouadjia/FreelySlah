// Is the public site up? Used by .github/workflows/uptime.yml, and by hand:
//   SITE=https://freelyslah.onrender.com node .github/scripts/check-site.mjs
// The free host sleeps and takes about a minute to wake up, and a deployment restarts it: only a site
// that stays wrong for several minutes fails.
const SITE = (process.env.SITE || "https://freelyslah.onrender.com").replace(/\/$/, "");
const TRIES = Number(process.env.TRIES || 8);
const PAUSE = Number(process.env.PAUSE || 20) * 1000;

const get = (path) => fetch(SITE + path, { signal: AbortSignal.timeout(60_000) });

/** What is wrong with the site, or "" when it works. */
const problem = async () => {
  try {
    const ready = await get("/api/health/ready");
    const health = await ready.json().catch(() => ({}));
    if (health.status !== "ready") return `the server is not ready (${ready.status}) ${JSON.stringify(health.checks || {})}`;
    if (health.staleJobs?.length) return `background jobs have stopped: ${health.staleJobs.join(", ")}`;
    const page = await get("/services");
    if (!page.ok) return `pages don't open (${page.status})`;
    const script = (await page.text()).match(/<script[^>]+src="(\/assets\/[^"]+)"/)?.[1];
    if (!script) return "pages open but are not the web app";
    const code = await get(script);
    return code.ok ? "" : `the web app's code doesn't load (${code.status})`;
  } catch (err) {
    return `no answer: ${err.cause?.code || err.name}`;
  }
};

let why = "";
for (let i = 1; i <= TRIES; i += 1) {
  why = await problem();
  if (!why) break;
  console.log(`Try ${i} of ${TRIES}: ${why}`);
  if (i < TRIES) await new Promise((r) => setTimeout(r, PAUSE));
}
if (why) {
  console.log(`::error title=The site is down::${SITE}: ${why}`);
  process.exitCode = 1;
} else console.log(`${SITE} is up.`);
