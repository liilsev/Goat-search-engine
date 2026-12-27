// Goat Search's own suggestions: popular searches and titles from Goat's index.
// Searches are counted as text only, with nothing about who searched, and are
// only suggested once they have been searched several times.

const MIN_HITS = 5;

const TABLE = `CREATE TABLE IF NOT EXISTS queries (
  q TEXT PRIMARY KEY,
  hits INTEGER NOT NULL DEFAULT 0,
  last_at INTEGER NOT NULL
)`;

/** Lower-cased query, or "" when it should never be shown to other people. */
export function shareable(raw: string): string {
  const q = raw.toLowerCase().replace(/\s+/g, " ").trim();
  if (q.length < 2 || q.length > 60) return "";
  // Addresses, e-mail, phone or card numbers and long codes can identify someone.
  if (/@|:\/\/|www\.|\d[\d\s().-]{5,}\d|\S{25,}/.test(q)) return "";
  return q;
}

const prefixPattern = (q: string) => q.replace(/[\\%_]/g, "\\$&") + "%";

export async function recordSearch(db: D1Database, raw: string): Promise<void> {
  const q = shareable(raw);
  if (!q) return;
  await db.prepare(TABLE).run();
  await db.prepare(
    "INSERT INTO queries (q, hits, last_at) VALUES (?, 1, ?) " +
    "ON CONFLICT(q) DO UPDATE SET hits = hits + 1, last_at = excluded.last_at"
  ).bind(q, Date.now()).run();
}

export async function suggest(db: D1Database, raw: string): Promise<string[]> {
  const q = raw.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60);
  if (q.length < 2) return [];
  const like = prefixPattern(q);
  await db.prepare(TABLE).run();
  const popular = await db.prepare(
    "SELECT q AS text FROM queries WHERE q LIKE ? ESCAPE '\\' AND hits >= ? ORDER BY hits DESC, last_at DESC LIMIT 6"
  ).bind(like, MIN_HITS).all<{ text: string }>();
  const titles = await db.prepare(
    "SELECT title AS text FROM pages WHERE title LIKE ? ESCAPE '\\' ORDER BY length(title) LIMIT 6"
  ).bind(like).all<{ text: string }>();
  const unique = new Map<string, string>();
  for (const row of [...popular.results, ...titles.results]) {
    const key = row.text.toLowerCase();
    if (!unique.has(key)) unique.set(key, row.text.slice(0, 80));
  }
  return [...unique.values()].slice(0, 6);
}
