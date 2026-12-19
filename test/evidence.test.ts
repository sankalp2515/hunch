import { describe, expect, it } from "vitest";
import { ageDays, costQuestion, judge, locate, makes, moneyMiss, moneyOf, moneyProof, neutral, pastQuestion, safeNote, solvedLine, sourceOf, threadKey, type Claim } from "../src/evidence";
import type { Post } from "../src/openui/types";

const NOW = Date.parse("2026-12-19T00:00:00Z");
const post = (p: Partial<Post> = {}): Post => ({ id: "r1", source: "reddit", title: "How do you solve this?", text: "I keep rebuilding the same screen every week.", url: "https://www.reddit.com/r/a/comments/abc/", community: "r/a", date: "2026-12-18T00:00:00Z", ...p });
const ask = (quote: string, state: Claim["state"] = "open"): Claim => ({ lane: "ask", quote, state });
const lane = (p: Post, c: Claim, window?: number) => judge(p, c, NOW, window).lane;

describe("dates", () => {
  it("counts whole days and refuses missing, broken and future dates", () => {
    expect(ageDays("2026-12-05T12:00:00Z", NOW)).toBe(13);
    expect(ageDays(undefined, NOW)).toBeUndefined();
    expect(ageDays("soon", NOW)).toBeUndefined();
    expect(ageDays("2026-12-19T18:00:00Z", NOW)).toBeUndefined();
    expect(ageDays("2026-12-19T00:20:00Z", NOW)).toBe(0);
  });
});

describe("quotes", () => {
  it("returns the post's own words, whatever the quote marks or spacing", () => {
    const p = post({ text: "First bit. I’ve tried three “libraries” — nothing sticks! Last bit." });
    expect(locate(p, "i've tried three \"libraries\" - nothing sticks")).toMatchObject({ text: "I’ve tried three “libraries” — nothing sticks!", where: "post" });
  });

  it("returns nothing for words that are not there", () => {
    expect(locate(post(), "I would pay for this today")).toBeNull();
    expect(locate(post(), "screen")).toBeNull();
  });

  it("widens to the sentence, so cropping can't reverse it", () => {
    const p = post({ text: "We looked around. I would never in my life agree to pay $30 for this. Moving on." });
    const hit = locate(p, "pay $30 for this");
    expect(hit?.text).toBe("I would never in my life agree to pay $30 for this.");
    expect(hit?.text.slice(hit.from, hit.to)).toBe("pay $30 for this");
  });

  it("keeps long text without full stops to a readable length", () => {
    const p = post({ text: `${"word ".repeat(200)}the broken part here ${"more ".repeat(200)}` });
    const hit = locate(p, "the broken part here");
    expect(hit!.text.length).toBeLessThan(340);
    expect(hit!.text.startsWith("…")).toBe(true);
  });

  it("treats a line break as the end of a thought", () => {
    const p = post({ text: "Things I tried\nthree invoicing apps in a row\nnothing stuck" });
    expect(locate(p, "invoicing apps in a row")?.text).toBe("three invoicing apps in a row");
  });

  it("says who wrote it", () => {
    const p = post({ replies: [{ by: "author", text: "The layout still looks generic to me." }, { by: "other", text: "Have you tried shadcn blocks yet?" }] });
    expect(locate(p, "layout still looks generic")?.where).toBe("author-reply");
    expect(locate(p, "tried shadcn blocks")?.where).toBe("reply");
  });
});

describe("a quote under the wrong number", () => {
  const a = post({ id: "r1", text: "Nothing to see in this one." });
  const b = post({ id: "r2", text: "Your invoicing app probably has reminders built in already." });
  it("goes to the one post that has the words", () => expect(sourceOf({ r1: a, r2: b }, "r1", "probably has reminders built in")?.id).toBe("r2"));
  it("stays put when two posts have them, or none does", () => {
    expect(sourceOf({ r1: a, r2: b, r3: { ...b, id: "r3" } }, "r1", "probably has reminders built in")?.id).toBe("r1");
    expect(sourceOf({ r1: a, r2: b }, "r1", "words nobody ever wrote here")?.id).toBe("r1");
  });
});

describe("who is worth asking", () => {
  const q = "I keep rebuilding the same screen";
  it("offers a recent, first-person, open problem", () => expect(judge(post(), ask(q), NOW)).toEqual({ lane: "ask" }));

  it.each([
    ["old", post({ date: "2026-11-20T00:00:00Z" }), ask(q), /29 days old/],
    ["undated", post({ date: undefined }), ask(q), /No usable date/],
    ["from the future", post({ date: "2026-12-19T18:00:00Z" }), ask(q), /No usable date/],
    ["closed", post({ closed: true }), ask(q), /no longer takes replies/],
    ["a launch post", post({ title: "I built a screen generator" }), ask(q), /something they made/],
    ["quoting someone else", post({ text: "", replies: [{ by: "other", text: "I keep rebuilding the same screen." }] }), ask(q), /someone else/],
    ["quoting nothing real", post(), ask("I badly need this product now"), /No matching words/],
    ["solved, by the model's reading", post(), ask(q, "solved"), /Check the thread/],
  ])("does not offer a thread that is %s", (_, p, c, why) => {
    const r = judge(p, c, NOW);
    expect(r.lane).toBe("research");
    expect(r.why).toMatch(why);
  });

  it("notices when the author says it's solved, and shows their sentence", () => {
    const p = post({ replies: [{ by: "author", text: "Thanks all. Sent the short version and that worked, they paid today." }] });
    expect(judge(p, ask(q), NOW)).toMatchObject({ lane: "research", proof: "Sent the short version and that worked, they paid today." });
    expect(solvedLine(post({ replies: [{ by: "author", text: "Tried it and it hasn't fixed it." }] }))).toBeUndefined();
    expect(solvedLine(post({ replies: [{ by: "other", text: "That worked for me." }] }))).toBeUndefined();
  });

  it("brings an older thread back when the window is wider", () => {
    expect(lane(post({ date: "2026-12-01T00:00:00Z" }), ask(q), 14)).toBe("research");
    expect(lane(post({ date: "2026-12-01T00:00:00Z" }), ask(q), 30)).toBe("ask");
  });

  it("never raises a lane the model lowered", () => {
    expect(lane(post(), { lane: "challenge", quote: q })).toBe("challenge");
    expect(lane(post(), { lane: "research", quote: q })).toBe("research");
  });

  it("lets the founder overrule it, with their reason", () => {
    expect(judge(post(), ask(q), NOW, 14, "selling")).toMatchObject({ lane: "research", byFounder: true, why: "You ruled this out: selling something." });
  });

  it("flags a maker from the body without ruling them out", () => {
    expect(makes(post({ text: "I maintain an open source charts library and I'm stuck on layout." }))).toBe(true);
    expect(makes(post({ text: "I built a spreadsheet to track it." }))).toBe(false);
  });
});

describe("money", () => {
  const of = (text: string, claimed: "budget" | "spend" | "free", extra: Partial<Post> = {}) => moneyProof(post({ text, ...extra }), text, claimed)?.kind ?? null;

  it.each([
    ["I would pay $30 per month for this.", "budget", "budget"],
    ["I wouldn't mind paying a small monthly fee for something reliable.", "budget", "budget"],
    ["I wouldn't mind paying a small monthly fee for something reliable.", "spend", "budget"],
    ["We already pay $50 monthly for this service.", "spend", "spend"],
    ["I'm spending around $58 a month on all of it.", "budget", "spend"],
    ["Paying $15 a month for FreshBooks, mostly for the invoices.", "spend", "spend"],
    ["I have paid as much as $250, but they didn't do the basics.", "spend", "spend"],
    ["Was paying 250.00 / year and now it's going to 324.00 / year.", "spend", "spend"],
    ["I have the $20/month ChatGPT subscription.", "spend", "spend"],
    ["I just use a spreadsheet and a calendar.", "free", "free"],
  ] as const)("files %s claimed as %s under %s", (text, claimed, kind) => expect(of(text, claimed)).toBe(kind));

  it.each([
    ["I would never pay $30 per month for this.", "budget", /can't or won't pay/],
    ["I'd rather not add another monthly subscription to my expenses.", "spend", /can't or won't pay/],
    ["I don't want to pay $150 to get all of the results.", "spend", /can't or won't pay/],
    ["We have no budget for this.", "budget", /can't or won't pay/],
    ["Would you pay $30 for a tool like this?", "budget", /question/],
    ["Is anyone actually paying for a tool that chases automatically?", "budget", /question/],
    ["I spend about two hours taking notes, then another hour on action items.", "spend", /Time, not money/],
    ["Ive looked at paid plugins but havent gotten buy-in yet to spend on one.", "budget", /can't or won't pay/],
    ["Lite: $23 a month, with 5 billable clients.", "spend", /Names a price/],
    ["Their pricing page says $80, but I use the free plan.", "spend", /Names a price/],
    ["Standard moves from $9.05 to $9.70 per user a month.", "budget", /Names a price/],
  ] as const)("does not count %s", (text, claimed, why) => {
    expect(of(text, claimed)).toBeNull();
    expect(moneyMiss(post({ text }), text, claimed)?.why).toMatch(why);
  });

  it("never credits the person who posted with someone else's budget", () => {
    const p = post({ replies: [{ by: "other", text: "I would pay $30 for this." }] });
    expect(moneyProof(p, "I would pay $30 for this", "budget")).toBeNull();
    expect(moneyMiss(p, "I would pay $30 for this", "budget")?.why).toMatch(/someone else/);
    expect(moneyOf(p)).toBeNull();
  });

  it("reads a budget the model cropped", () => {
    const p = post({ text: "Honestly I would never pay $30 for this." });
    expect(moneyProof(p, "pay $30 for this", "budget")).toBeNull();
  });

  it("reads what one person says about their own money", () => {
    expect(moneyOf(post({ text: "It's slow. We already pay $50 monthly for this service. Help." }))).toEqual({ kind: "spend", text: "We already pay $50 monthly for this service." });
    expect(moneyOf(post({ text: "I spend two hours on it every week." }))?.kind).toBe("time");
    expect(moneyOf(post({ text: "I hate sending the chasers, and it costs me a LOT of time." }))?.kind).toBe("time");
    expect(moneyOf(post())).toBeNull();
    expect(moneyOf(post({ title: "I built a billing app", text: "I would pay for ads." }))).toBeNull();
  });

  it("hides a note that names an amount the source does not", () => {
    expect(safeNote("They would pay $40.", "I pay $15 now")).toBe("");
    expect(safeNote("They pay $15 today.", "I pay $15 now")).toBe("They pay $15 today.");
  });
});

describe("questions", () => {
  it("drops the part that asks for an opinion", () => {
    expect(pastQuestion("You spend an hour checking notes. What did you miss last week? Would a tool that drafts them help?")).toBe("You spend an hour checking notes. What did you miss last week?");
    expect(pastQuestion("You delete the apologies. If a tool drafted it, would you send it sooner?")).toBe("You delete the apologies. What happened the last time?");
    expect(pastQuestion("")).toBe("");
  });
  it("asks what it cost, never what they would pay", () => {
    expect(costQuestion("How many hours did chasing take you last month?")).toMatch(/How many hours/);
    expect(costQuestion("What would you pay per month?")).toMatch(/cost you last month/);
    expect(costQuestion("Ask the r15 dev what it costs them?")).toMatch(/cost you last month/);
  });
});

describe("people are they", () => {
  it.each([
    ["He already sends reminders and still can't raise it.", "They already send reminders and still can't raise it."],
    ["She misses her deadlines and he's tired.", "They miss their deadlines and they're tired."],
    ["Whether he'll write it himself, or she tries again.", "Whether they'll write it themselves, or they try again."],
    ["It matters to him. She was late and doesn't know his name.", "It matters to them. They were late and don't know their name."],
    ["The team sends reminders.", "The team sends reminders."],
  ])("%s", (a, b) => expect(neutral(a)).toBe(b));
});

describe("thread keys", () => {
  it("is the same thread whatever the link looks like, and different across sites", () => {
    expect(threadKey({ source: "reddit", url: "https://www.reddit.com/r/a/comments/AbC/title/" })).toBe("reddit:abc");
    expect(threadKey({ source: "reddit", url: "https://www.reddit.com/comments/abc/" })).toBe("reddit:abc");
    expect(threadKey({ source: "hn", url: "https://news.ycombinator.com/item?id=42" })).toBe("hn:42");
  });
});
