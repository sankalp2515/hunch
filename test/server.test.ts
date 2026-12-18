import { createParser, mergeStatements } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import demo from "../fixtures/demo.json" with { type: "json" };
import spec from "../src/openui/spec.json" with { type: "json" };
import { HN, REDDIT, fillInput, rank } from "../server/monid";
import { hnPost, interleave, number, reachable, redditPost, rowsOf, toIso } from "../server/posts";

describe("posts", () => {
  it("reads a ScrapeCreators Reddit post", () => {
    const p = redditPost({ id: "abc12", title: "How do you chase invoices?", subreddit: "freelance", selftext: "It takes &amp; hours", author: "u1", score: 12, num_comments: 4, created_utc: 1765000000 });
    expect(p).toMatchObject({ source: "reddit", url: "https://www.reddit.com/comments/abc12/", community: "r/freelance", text: "It takes & hours", score: 12, comments: 4 });
    expect(p?.date).toBe(new Date(1765000000 * 1000).toISOString());
  });

  it("prefers the permalink, strips t3_ and normalises old.reddit links", () => {
    expect(redditPost({ id: "t3_x", title: "T", permalink: "/r/a/comments/x/t/" })?.url).toBe("https://www.reddit.com/r/a/comments/x/t/");
    expect(redditPost({ id: "t3_x", title: "T" })?.url).toBe("https://www.reddit.com/comments/x/");
    expect(redditPost({ title: "T", url: "https://old.reddit.com/r/a/comments/y/" })?.url).toBe("https://www.reddit.com/r/a/comments/y/");
  });

  it("rejects posts that are not on Reddit or have no title", () => {
    expect(redditPost({ id: "", title: "T", url: "https://evil.example/" })).toBeNull();
    expect(redditPost({ id: "x", title: "" })).toBeNull();
  });

  it("reads a Hacker News Algolia hit", () => {
    expect(hnPost({ objectID: "42", title: "Show HN: X", points: 9, num_comments: 2, created_at: "2026-12-01T00:00:00Z", author: "pg" })).toMatchObject({
      source: "hn", url: "https://news.ycombinator.com/item?id=42", score: 9, comments: 2, author: "pg",
    });
  });

  it("finds the rows however the provider wraps them", () => {
    expect(rowsOf({ success: true, data: { posts: [{ a: 1 }, { a: 2 }] }, meta: [{ b: 1 }] })).toHaveLength(2);
    expect(rowsOf(null)).toEqual([]);
  });

  it("reads seconds, milliseconds and ISO dates", () => {
    expect(toIso(1765000000)).toBe(toIso(1765000000000));
    expect(toIso("2026-12-01T00:00:00Z")).toBe("2026-12-01T00:00:00.000Z");
    expect(toIso("soon")).toBeUndefined();
  });

  it("drops repeats and cross-posts, then numbers by source", () => {
    const base = { text: "", community: "r/a", source: "reddit" as const };
    const out = number([
      { ...base, title: "Same", author: "u", url: "https://www.reddit.com/r/a/comments/1/" },
      { ...base, title: "Same", author: "u", url: "https://www.reddit.com/r/b/comments/2/" },
      { ...base, title: "Other", author: "u", url: "https://www.reddit.com/r/a/comments/1" },
      { ...base, source: "hn", title: "HN", url: "https://news.ycombinator.com/item?id=1" },
    ]);
    expect(out.map((p) => p.id)).toEqual(["r1", "h1"]);
  });

  it("takes turns between searches and drops old posts", () => {
    expect(interleave([[1, 2, 3], [9], [7, 8]])).toEqual([1, 9, 7, 2, 8, 3]);
    const now = Date.parse("2026-12-18");
    expect(reachable({ date: "2026-12-01" }, now)).toBe(true);
    expect(reachable({ date: "2024-01-01" }, now)).toBe(false);
    expect(reachable({}, now)).toBe(true);
  });
});

describe("monid tools", () => {
  const results = [
    { provider: "scrapecreators", endpoint: "/reddit/search", description: "Search Reddit posts", price: { amount: 0.002 } },
    { provider: "other", endpoint: "/reddit/search", description: "Reddit search", price: { amount: 0.001 } },
    { provider: "sft", endpoint: "/free/reddit/search", description: "Free Reddit search", price: { amount: 0 } },
    { provider: "x", endpoint: "/reddit/user", description: "Reddit user profile", price: { amount: 0.001 } },
    { provider: "pricey", endpoint: "/reddit/search", description: "Reddit search", price: { amount: 0.5 } },
  ];

  it("tries the known tool first, then a cheaper paid one, then a free one", () => {
    expect(rank(REDDIT, results, false).map((t) => t.provider)).toEqual(["scrapecreators", "other", "sft"]);
  });

  it("uses only free tools when the wallet is empty", () => {
    expect(rank(REDDIT, results, true).map((t) => t.endpoint)).toEqual(["/free/reddit/search"]);
  });

  it("ignores tools about another site", () => {
    expect(rank(HN, results, false)).toEqual([]);
  });

  it("fills a sectioned schema from its field names and enums", () => {
    const schema = {
      properties: {
        queryParams: {
          properties: {
            query: { type: "string" },
            sort: { enum: ["relevance", "new", "top"] },
            filter: { enum: ["posts", "comments"] },
            timeframe: { enum: ["all", "week", "month"] },
            after: { type: "string" },
          },
        },
      },
    };
    expect(fillInput(schema, { query: "late invoices", sort: "new", limit: 15 })).toEqual({
      queryParams: { query: "late invoices", sort: "new", filter: "posts", timeframe: "month" },
    });
  });

  it("fills a flat schema, including array search terms and limits", () => {
    const schema = { properties: { searchTerms: { type: "array" }, hits_per_page: { type: "number" }, type: { enum: ["story", "comment"] } } };
    expect(fillInput(schema, { query: "q", sort: "relevance", limit: 15 })).toEqual({ searchTerms: ["q"], hits_per_page: 15, type: "story" });
    expect(fillInput({ properties: { q: { type: "string" }, hitsPerPage: { type: "integer" } } }, { query: "q", sort: "relevance", limit: 15 })).toEqual({ q: "q", hitsPerPage: 15 });
  });

  it("falls back to the cookbook's Reddit input when there is no schema", () => {
    expect(fillInput(null, { query: "q", sort: "relevance", limit: 15 })).toEqual({ queryParams: { query: "q", filter: "posts", sort: "relevance" } });
  });
});

describe("the sample hunt", () => {
  const parser = createParser((spec as unknown as { schema: never }).schema);
  const ids = new Set(demo.events.flatMap((e) => ("posts" in e ? (e.posts as { id: string }[]).map((p) => p.id) : [])));

  it("parses with no errors against the component library", () => {
    const result = parser.parse(demo.program);
    expect(result.root?.typeName).toBe("Hunt");
    expect(result.meta.errors.filter((e) => e.severity !== "warning")).toEqual([]);
    // Every block must survive parsing. A component named after a built-in (Filter) was silently dropped.
    const blocks = (result.root?.props.blocks as { typeName: string }[]).map((b) => b.typeName);
    expect(blocks).toEqual(["Verdict", "Tabs", "Queue", "Fresh", "NextSteps"]);
  });

  it("names no component after a built-in function", () => {
    const builtins = ["Filter", "Count", "Sum", "Sort", "Map", "Set", "Reset", "Run", "Action", "Query", "Mutation"];
    expect(Object.keys((spec as { components: object }).components).filter((n) => builtins.includes(n))).toEqual([]);
  });

  it("cites only posts that were fetched", () => {
    const cited = [...demo.program.matchAll(/"([rh]\d+)"/g)].map((m) => m[1]);
    expect(cited.length).toBeGreaterThan(10);
    expect(cited.filter((id) => !ids.has(id))).toEqual([]);
  });

  it("applies every follow-up patch cleanly", () => {
    for (const f of demo.followups) {
      const merged = mergeStatements(demo.program, f.patch);
      const result = parser.parse(merged);
      expect(result.root?.typeName).toBe("Hunt");
      expect(result.meta.errors.filter((e) => e.severity !== "warning")).toEqual([]);
    }
  });
});
