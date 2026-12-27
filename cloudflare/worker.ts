import { proxyImage, runSearch } from "./meta";
import { recordSearch, suggest } from "./suggest";

export interface Env {
  DB: D1Database;
  CRAWL_SECRET: string;
  GEMINI_API_KEY?: string;
  SEED_URLS?: string;
  CRAWL_BATCH_SIZE?: string;
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
  });
}

function cleanText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ").trim().slice(0, 12000);
}

function validUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (!["http:", "https:"].includes(u.protocol)) return null;
    if (u.username || u.password || u.port && !["80", "443"].includes(u.port)) return null;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") ||
        h.endsWith(".internal") || /^\d{1,3}(\.\d{1,3}){3}$/.test(h) ||
        h.includes(":")) return null;
    u.hash = "";
    return u;
  } catch { return null; }
}

function allowedByRobots(robots: string, pathname: string): boolean {
  let blocked = false;
  let applies = false;
  for (const line of robots.split(/\r?\n/)) {
    const [rawKey, ...rest] = line.split(":");
    const key = rawKey?.trim().toLowerCase();
    const value = rest.join(":").trim();
    if (key === "user-agent") applies = value === "*" || value.toLowerCase().includes("goatbot");
    if (applies && key === "disallow" && value && pathname.startsWith(value)) blocked = true;
    if (applies && key === "allow" && value && pathname.startsWith(value)) blocked = false;
  }
  return !blocked;
}

async function enqueue(env: Env, raw: string, depth = 0) {
  const u = validUrl(raw);
  if (!u) return;
  await env.DB.prepare(
    "INSERT OR IGNORE INTO crawl_queue(url,host,depth,next_fetch,status) VALUES(?,?,?,0,'pending')"
  ).bind(u.toString(), u.hostname, depth).run();
}

async function crawlOne(env: Env): Promise<boolean> {
  const now = Date.now();
  const item = await env.DB.prepare(
    "SELECT q.id,q.url,q.host,q.depth FROM crawl_queue q " +
    "LEFT JOIN host_state h ON h.host=q.host " +
    "WHERE q.status='pending' AND q.next_fetch<=? AND COALESCE(h.last_crawl,0)<=? " +
    "ORDER BY q.depth ASC,q.id ASC LIMIT 1"
  ).bind(now, now - 5000).first<{id:number;url:string;host:string;depth:number}>();
  if (!item) return false;

  await env.DB.prepare("UPDATE crawl_queue SET status='working' WHERE id=?").bind(item.id).run();
  try {
    const target = validUrl(item.url);
    if (!target) throw new Error("Rejected URL");
    let robots = await env.DB.prepare("SELECT robots FROM host_state WHERE host=?")
      .bind(item.host).first<{robots:string}>();
    if (!robots) {
      let rules = "";
      try {
        const rr = await fetch(new URL("/robots.txt", target.origin), {
          headers: { "User-Agent": "GoatBot/0.1 (+https://goat-search.pages.dev/bot)" },
          redirect: "manual",
        });
        if (rr.ok) rules = (await rr.text()).slice(0, 20000);
      } catch { /* unavailable robots file: proceed with conservative pacing */ }
      await env.DB.prepare(
        "INSERT OR REPLACE INTO host_state(host,last_crawl,robots) VALUES(?,?,?)"
      ).bind(item.host, 0, rules).run();
      robots = { robots: rules };
    }
    if (!allowedByRobots(robots.robots, target.pathname)) {
      await env.DB.prepare("UPDATE crawl_queue SET status='skipped' WHERE id=?").bind(item.id).run();
      return true;
    }

    const response = await fetch(target.toString(), {
      headers: {
        "User-Agent": "GoatBot/0.1 (+https://goat-search.pages.dev/bot)",
        "Accept": "text/html,application/xhtml+xml",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("Location");
      if (location) {
        const redirected = validUrl(new URL(location, target).toString());
        if (redirected && redirected.hostname === target.hostname) await enqueue(env, redirected.toString(), item.depth);
      }
      throw new Error("Redirect deferred");
    }
    const type = response.headers.get("content-type") || "";
    if (!response.ok || !type.includes("text/html")) throw new Error("Not an HTML page");
    const html = (await response.text()).slice(0, 200000);
    const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || target.hostname)
      .replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
    const description = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']*)/i)?.[1]?.slice(0, 500) || "";
    const body = cleanText(html);
    await env.DB.prepare(
      "INSERT INTO pages(url,host,title,description,body,indexed_at) VALUES(?,?,?,?,?,?) " +
      "ON CONFLICT(url) DO UPDATE SET title=excluded.title,description=excluded.description," +
      "body=excluded.body,indexed_at=excluded.indexed_at"
    ).bind(target.toString(), item.host, title, description, body, now).run();

    if (item.depth < 2) {
      const links = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["']/gi)].slice(0, 40);
      for (const match of links) {
        try {
          const link = validUrl(new URL(match[1], target).toString());
          if (link && link.hostname === target.hostname) await enqueue(env, link.toString(), item.depth + 1);
        } catch { /* ignore malformed links */ }
      }
    }
    await env.DB.prepare("UPDATE host_state SET last_crawl=? WHERE host=?").bind(now, item.host).run();
    await env.DB.prepare("UPDATE crawl_queue SET status='done' WHERE id=?").bind(item.id).run();
  } catch {
    await env.DB.prepare("UPDATE crawl_queue SET status='pending',next_fetch=? WHERE id=?")
      .bind(now + 3600000, item.id).run();
  }
  return true;
}

async function seed(env: Env) {
  for (const url of (env.SEED_URLS || "").split(",").map(s => s.trim()).filter(Boolean)) {
    await enqueue(env, url, 0);
  }
}

async function searchOwnIndex(env: Env, query: string) {
  const q = query.trim().slice(0, 160);
  const terms = q.split(/\s+/).filter(Boolean).slice(0, 8);
  if (q.length < 2 || !terms.length) return [];
  const where = terms.map(() => "(title LIKE ? OR description LIKE ? OR body LIKE ?)").join(" AND ");
  const binds = terms.flatMap(t => { const v = "%" + t.replace(/[%_]/g, "") + "%"; return [v,v,v]; });
  const rows = await env.DB.prepare(
    `SELECT url,title,host,description,substr(body,1,360) AS snippet FROM pages WHERE ${where} ORDER BY ` +
    "(CASE WHEN title LIKE ? THEN 5 ELSE 0 END + CASE WHEN description LIKE ? THEN 2 ELSE 0 END) DESC,indexed_at DESC LIMIT 10"
  ).bind(...binds, "%" + q + "%", "%" + q + "%").all<{
    url: string; title: string; host: string; description: string; snippet: string;
  }>();
  return rows.results.map(row => ({
    url: row.url,
    title: row.title || row.host,
    domain: row.host,
    pathLabel: new URL(row.url).pathname || "/",
    snippet: row.description || row.snippet || "",
    sourceType: "web",
  }));
}

async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });

  if (url.pathname === "/api/health") {
    const count = await env.DB.prepare("SELECT COUNT(*) AS count FROM pages").first<{count:number}>();
    return json({ name: "Goat Search", engine: "independent-d1-index", indexedPages: count?.count ?? 0 });
  }

  if (url.pathname === "/api/suggest" && request.method === "GET") {
    try {
      return json({ suggestions: await suggest(env.DB, url.searchParams.get("q") || "") });
    } catch {
      return json({ suggestions: [] });
    }
  }

  if (url.pathname === "/api/img" && request.method === "GET") return proxyImage(url);

  if (url.pathname === "/api/search" && (request.method === "GET" || request.method === "POST")) {
    let body: Record<string, unknown> = {
      query: url.searchParams.get("q") || "",
      mode: url.searchParams.get("mode") || "all",
      page: Number(url.searchParams.get("page") || 1),
    };
    if (request.method === "POST") {
      try {
        body = await request.json() as Record<string, unknown>;
      } catch {
        return json({ error: "Invalid JSON request body" }, 400);
      }
    }
    let status = 200;
    let data: any = {};
    const res = {
      status(code: number) { status = code; return res; },
      json(value: unknown) { data = value; return res; },
    };
    await runSearch({ body, headers: { "user-agent": request.headers.get("User-Agent") || "" } }, res, env.GEMINI_API_KEY);

    // Count the search, without anything about who made it, for suggestions.
    if (status === 200 && data.page === 1 && data.mode === "all" && data.sources?.length) {
      try { await recordSearch(env.DB, String(data.query || "")); } catch { /* search still works */ }
    }

    // Add matches from Goat's own index below the web results.
    if (status === 200 && data.page === 1 && (data.mode === "all" || data.mode === "goat")) {
      try {
        const seen = new Set(data.sources.map((x: { url: string }) => x.url.replace(/\/$/, "")));
        let id = data.sources.reduce((max: number, x: { id: number }) => Math.max(max, x.id), 0);
        for (const own of await searchOwnIndex(env, data.query)) {
          if (!seen.has(own.url.replace(/\/$/, ""))) data.sources.push({ ...own, id: ++id });
        }
      } catch { /* the web results still work if the index fails */ }
    }
    return json(data, status);
  }

  if (url.pathname === "/api/crawl" && request.method === "POST") {
    if (!env.CRAWL_SECRET || request.headers.get("Authorization") !== `Bearer ${env.CRAWL_SECRET}`) {
      return json({ error: "Unauthorized" }, 401);
    }
    await seed(env);
    let processed = 0;
    const batch = Math.min(10, Math.max(1, Number(env.CRAWL_BATCH_SIZE || 5)));
    while (processed < batch && await crawlOne(env)) processed++;
    return json({ processed });
  }

  return json({ error: "Not found" }, 404);
}

export default {
  fetch: handle,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil((async () => {
      // Requeue pages left in 'working' by a run that was cut off.
      await env.DB.prepare("UPDATE crawl_queue SET status='pending' WHERE status='working'").run();
      await seed(env);
      const batch = Math.min(10, Math.max(1, Number(env.CRAWL_BATCH_SIZE || 5)));
      for (let i = 0; i < batch; i++) if (!await crawlOne(env)) break;
    })());
  },
};
