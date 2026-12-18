import type { Post } from "../src/openui/types.js";

type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);

/** Seconds, milliseconds or an ISO string, as an ISO date. */
export function toIso(v: unknown): string | undefined {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return new Date(v).toISOString();
  const n = num(v);
  if (n === undefined) return undefined;
  return new Date(n < 1e12 ? n * 1000 : n).toISOString();
}

const clean = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ").trim();

/** Every array of objects in a provider payload, largest first. Providers wrap their rows differently. */
export function rowsOf(output: unknown): Json[] {
  const found: Json[][] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 4 || v === null || typeof v !== "object") return;
    if (Array.isArray(v)) {
      const objs = v.filter((x): x is Json => !!x && typeof x === "object" && !Array.isArray(x));
      if (objs.length) found.push(objs);
      return;
    }
    for (const child of Object.values(v)) walk(child, depth + 1);
  };
  walk(output, 0);
  return found.sort((a, b) => b.length - a.length)[0] ?? [];
}

/** A Reddit post from the ScrapeCreators search payload, or null if it lacks what a card needs. */
export function redditPost(r: Json): Omit<Post, "id"> | null {
  const id = str(r.id).replace(/^t3_/, "");
  const title = clean(str(r.title));
  if (!title) return null;
  const permalink = str(r.permalink);
  const url = permalink ? `https://www.reddit.com${permalink.startsWith("/") ? "" : "/"}${permalink}` : id ? `https://www.reddit.com/comments/${id}/` : str(r.url).replace(/^https:\/\/(old|new|m)\./, "https://www.");
  if (!/^https:\/\/(www\.)?reddit\.com\//.test(url)) return null;
  const sub = (str(r.subreddit) || str(r.subreddit_name_prefixed)).replace(/^r\//, "");
  return {
    source: "reddit",
    title,
    text: clean(str(r.selftext) || str(r.body)).slice(0, 1200),
    url,
    community: sub ? `r/${sub}` : "Reddit",
    author: str(r.author) || undefined,
    date: toIso(r.created_utc ?? r.created ?? r.created_at),
    score: num(r.score ?? r.ups),
    comments: num(r.num_comments ?? r.comments),
  };
}

/** A Hacker News story or comment from an Algolia-shaped payload. */
export function hnPost(r: Json): Omit<Post, "id"> | null {
  const objectID = str(r.objectID ?? r.id ?? r.story_id);
  const title = clean(str(r.title ?? r.story_title));
  if (!title || !objectID) return null;
  return {
    source: "hn",
    title,
    text: clean(str(r.story_text ?? r.comment_text ?? r.text)).slice(0, 1200),
    url: `https://news.ycombinator.com/item?id=${objectID}`,
    community: "Hacker News",
    author: str(r.author ?? r.by) || undefined,
    date: toIso(r.created_at ?? r.created_at_i ?? r.time),
    score: num(r.points ?? r.score),
    comments: num(r.num_comments ?? r.descendants),
  };
}

/** Takes turns between searches, so every angle is represented and each keeps its relevance order. */
export function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

/** True for posts recent enough that a reply still makes sense. Undated posts are kept. */
export const reachable = (p: { date?: string }, now = Date.now(), days = 365) => !p.date || now - new Date(p.date).getTime() < days * 86_400_000;

/** Drops repeats, by link and by cross-posted title, and gives each post a short id the model cites: r1, r2… for Reddit, h1, h2… for HN. */
export function number(items: Omit<Post, "id">[], max = 30): Post[] {
  const seen = new Set<string>();
  const counts = { reddit: 0, hn: 0 };
  const out: Post[] = [];
  for (const p of items) {
    const key = p.url.replace(/\/$/, "").toLowerCase();
    const title = `${p.author ?? ""}|${p.title.toLowerCase()}`;
    if (seen.has(key) || seen.has(title)) continue;
    seen.add(key).add(title);
    counts[p.source]++;
    out.push({ ...p, id: `${p.source === "hn" ? "h" : "r"}${counts[p.source]}` });
    if (out.length >= max) break;
  }
  return out;
}

/** The posts as the model sees them: id, place, age, engagement, title and an excerpt. */
export function forPrompt(posts: Post[], now = Date.now()): string {
  return posts
    .map((p) => {
      const days = p.date ? Math.max(0, Math.round((now - new Date(p.date).getTime()) / 86_400_000)) : undefined;
      const meta = [p.community, days !== undefined ? `${days}d ago` : "", p.score != null ? `${p.score} pts` : "", p.comments != null ? `${p.comments} comments` : ""].filter(Boolean).join(", ");
      return `${p.id} [${meta}] ${p.title.slice(0, 200)}${p.text ? `\n   ${p.text.slice(0, 500)}` : ""}`;
    })
    .join("\n");
}
