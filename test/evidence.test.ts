import { describe, expect, it } from "vitest";
import { ageDays, backs, costQuestion, named, rejects, stanceOn, probe, tools, unbacked, introduce, judge, locate, makes, meets, moneyMiss, moneyOf, moneyProof, neutral, overlap, pastQuestion, safeNote, solvedLine, sourceOf, threadKey, type Claim } from "../src/evidence";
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

  it("does not offer a maker the model itself describes as one", () => {
    expect(judge(post(), { ...ask(q), who: "Builder of Mostra, agent-built pages" }, NOW).why).toMatch(/already make something like this/);
    expect(judge(post(), { ...ask(q), why: "They shipped the idea and admit it has no traction." }, NOW).lane).toBe("research");
    expect(judge(post(), { ...ask(q), who: "Building a site that redesigns itself", why: "They built a spreadsheet and it broke." }, NOW).lane).toBe("ask");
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

describe("a condition the founder sets", () => {
  const jira = { label: "mentions Jira", words: ["Jira"] };
  const q = "I keep rebuilding the same screen";
  const rule = (p: Post, window?: number) => judge(p, ask(q), NOW, window, undefined, jira);
  it("is met only by the author's own words, with the sentence that shows it", () => {
    const p = post({ text: "I keep rebuilding the same screen. Then I paste it into jira by hand." });
    expect(rule(p)).toEqual({ lane: "ask" });
    expect(meets(p, jira).proof).toBe("Then I paste it into jira by hand.");
    expect(rule(post({ replies: [{ by: "author", text: "It all lands in Jira, sadly." }] })).lane).toBe("ask");
  });
  it("moves everyone else to research and says why", () => {
    expect(rule(post())).toMatchObject({ lane: "research", unmet: true, why: 'Nothing the author wrote shows "mentions Jira".' });
    expect(rule(post({ replies: [{ by: "other", text: "Use Jira for this." }] }))).toMatchObject({ lane: "research", why: expect.stringMatching(/Someone else in the thread/) });
    expect(rule(post({ text: "I keep rebuilding the same screen with xjira." })).lane).toBe("research");
  });
  it("still holds with a wider window, and never lifts another check", () => {
    const old = post({ date: "2026-12-01T00:00:00Z" });
    expect(rule(old, 90).lane).toBe("research");
    expect(rule({ ...old, text: `${old.text} In Jira.` }, 14).why).toMatch(/days old/);
    expect(rule({ ...old, text: `${old.text} In Jira.` }, 90).lane).toBe("ask");
    expect(judge(post({ text: "I keep rebuilding the same screen in Jira." }), ask(q), NOW, 14, "solved", jira).byFounder).toBe(true);
  });
});

describe("who is writing", () => {
  it("doesn't give the writer somebody else's role", () => {
    const p = post({ text: "I'm testing Kylon. My sales lead hated the first version." });
    expect(introduce(p, "Sales lead testing Kylon on transcripts")).toBe("Team testing Kylon on transcripts");
    expect(introduce(p, "Ask the sales lead already testing it")).toBe("Ask the team already testing it");
  });
  it("keeps a role they claim, and leaves others alone", () => {
    expect(introduce(post({ text: "I'm a sales lead. My sales lead friend agrees." }), "Sales lead with a messy inbox")).toBe("Sales lead with a messy inbox");
    expect(introduce(post(), "Freelancer with a slow client")).toBe("Freelancer with a slow client");
    expect(introduce(post({ text: "My client never pays." }), "Consultant whose client's bill is late")).toBe("Consultant whose client's bill is late");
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
    ["Put automatic reminders on every invoice, your app has them.", "free", "free"],
    ["Is there anything free that does this, or do people pay?", "free", null],
    ["I just use a spreadsheet and a calendar.", "free", "free"],
  ] as const)("files %s claimed as %s under %s", (text, claimed, kind) => expect(of(text, claimed)).toBe(kind));

  it.each([
    ["I would never pay $30 per month for this.", "budget", /can't or won't pay/],
    ["I'd rather not add another monthly subscription to my expenses.", "spend", /can't or won't pay/],
    ["I don't want to pay $150 to get all of the results.", "spend", /can't or won't pay/],
    ["I want to cancel my Jira Premium subscription.", "spend", /can't or won't pay/],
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
    expect(safeNote("Some pay $250/month for this.", "I have paid as much as $250")).toBe("");
    expect(safeNote("Pays $15 a month.", "Paying $15 monthly")).toBe("Pays $15 a month.");
  });
});

describe("questions", () => {
  it("drops the part that asks for an opinion", () => {
    expect(pastQuestion("You spend an hour checking notes. What did you miss last week? Would a tool that drafts them help?")).toBe("You spend an hour checking notes. What did you miss last week?");
    expect(pastQuestion("You delete the apologies. If a tool drafted it, would you send it sooner?")).toBe("You delete the apologies. Where did that break the last time?");
    expect(pastQuestion("Would you want this?", "I tried Zapier, but it was fragile.")).toBe("You wrote “I tried Zapier, but it was fragile”. Where did that break the last time?");
    expect(pastQuestion("You keep the quote. Which task did you reject last? And how long did it take?")).toBe("You keep the quote. Which task did you reject last?");
    expect(pastQuestion("")).toBe("");
  });
  it("asks what it cost, never what they would pay", () => {
    expect(costQuestion("How many hours did chasing take you last month?")).toMatch(/How many hours/);
    expect(costQuestion("What would you pay per month?")).toMatch(/cost you last month/);
    expect(costQuestion("What would make a separate $10 tool worth adding?")).toMatch(/cost you last month/);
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

describe("a headline about the wrong person", () => {
  it("shares more words with the other thread", () => {
    const h = "Ask the BA who built a Jira story generator";
    expect(overlap(h, "Business analyst who built a Jira story generator")).toBeGreaterThan(overlap(h, "Team testing Kylon on Granola transcripts"));
  });
});

describe("thread keys", () => {
  it("is the same thread whatever the link looks like, and different across sites", () => {
    expect(threadKey({ source: "reddit", url: "https://www.reddit.com/r/a/comments/AbC/title/" })).toBe("reddit:abc");
    expect(threadKey({ source: "reddit", url: "https://www.reddit.com/comments/abc/" })).toBe("reddit:abc");
    expect(threadKey({ source: "hn", url: "https://news.ycombinator.com/item?id=42" })).toBe("hn:42");
  });
});

describe("the problem and the founder's answer", () => {
  it("finds what an idea names, not its ordinary words", () => {
    expect(named("A tool that turns meeting notes into Jira tickets")).toEqual(["Jira"]);
    expect(named("An SDK that lets AI apps answer with real UI instead of text")).toEqual([]);
    expect(named("Sync Stripe refunds into QuickBooks")).toEqual(["Stripe", "QuickBooks"]);
    expect(named("Jira tickets from meeting notes")).toEqual(["Jira"]);
    expect(named("convert notes to jira tickets")).toEqual(["Jira"]);
    expect(named("A linear way to plan sprints with your teams")).toEqual([]);
    expect(named("A scheduling app for dog walkers")).toEqual([]);
  });
  it("matches whole words only", () => {
    expect(backs(post({ text: "We use Jirathon for this." }), "Jira")).toBe(false);
    expect(backs(post({ text: "Our Jiras are a mess." }), "Jira")).toBe(true);
  });
  it("does not count a mention that turns against the tool", () => {
    const idea = "A tool for Jira tickets";
    const claim = "Teams want Jira tickets";
    expect(unbacked(claim, idea, [post({ text: "We stopped using Jira." })])).toBe("Jira");
    expect(unbacked(claim, idea, [post({ text: "We never want Jira tickets." })])).toBe("Jira");
    expect(unbacked(claim, idea, [post({ text: "I want Jira tickets." })])).toBeUndefined();
    expect(unbacked(claim, idea, [])).toBe("Jira");
    expect(unbacked(claim, idea, [post({ replies: [{ by: "author", text: "Everything ends up in Jira." }] })])).toBeUndefined();
  });
  it("catches a line that says the authors want what only the idea names", () => {
    const pain = post({ text: "Remembering who agreed to do what a few days later is the annoying part." });
    const idea = "A tool that turns meeting notes into Jira tickets";
    expect(unbacked("Teams already want action items sent to Jira.", idea, [pain])).toBe("Jira");
    expect(unbacked("People lose track of who agreed to what.", idea, [pain])).toBeUndefined();
    expect(unbacked("Teams want them in Jira.", idea, [pain, post({ text: "We paste them into Jira by hand." })])).toBeUndefined();
    expect(backs(post({ replies: [{ by: "other", text: "Jira works." }] }), "Jira")).toBe(false);
  });
  it("lists the tools an author names, where their work goes today", () => {
    expect(tools(post({ text: "Getting a summary is nice. Bluedot has both. What are you using?" }))).toEqual(["Bluedot"]);
    expect(tools(post({ text: "The meeting is weekly, and we use Ninety, which needs a format. Half the time AI fails." }))).toEqual(["Ninety"]);
    expect(tools(post({ text: "Ideally, I’d like a tool. It also needs to be bot-free. Any recommendations?" }))).toEqual([]);
    expect(tools(post({ text: "We moved from Jira to Linear." }), ["Jira"])).toEqual(["Linear"]);
  });
  it("asks about the workflow in the past, without naming the answer", () => {
    expect(probe("remembering who agreed to do what a few days later")).toBe("You wrote “remembering who agreed to do what a few days later”. The last time that happened, where did the work end up, and what got lost?");
    const long = probe("spend about two hours just listening and taking notes, then another hour trying to make sure I’ve captured all the action items");
    expect(long).toMatch(/^You wrote “spend about two hours just listening and taking notes”\./);
    expect(pastQuestion(long)).toBe(long);
    expect(probe("")).toBe("The last time that happened, where did the work end up, and what got lost?");
  });
});

describe("an author who turned against the idea's tool", () => {
  const condition = { label: "mentions Jira", words: ["Jira"] };
  const left = post({ text: "We stopped using Jira because the tickets were a mess. I still lose action items after every standup." });
  it("is never counted as a mention, and is kept apart as against", () => {
    expect(backs(left, "Jira")).toBe(false);
    expect(rejects(left, "Jira")).toBe(true);
    expect(stanceOn(left, ["Jira"]).against).toMatch(/stopped using Jira/);
  });
  it("judges the clause, so a use with a complaint elsewhere still counts", () => {
    const uses = post({ text: "We use Jira, but I don't trust the notes we paste in." });
    expect(backs(uses, "Jira")).toBe(true);
    expect(rejects(uses, "Jira")).toBe(false);
    expect(backs(post({ text: "We moved away from Jira last year." }), "Jira")).toBe(false);
    expect(backs(post({ text: "Everything ends up in Jira, which nobody reads." }), "Jira")).toBe(true);
  });
  it("leaves the shortlist under the founder's condition, with their own words as the reason", () => {
    const r = judge(left, ask("I still lose action items after every standup"), NOW, 14, undefined, condition);
    expect(r).toMatchObject({ lane: "research", unmet: true });
    expect(r.proof).toMatch(/stopped using Jira/);
    expect(meets(left, condition).proof).toBeUndefined();
  });
  it("still lets a commenter's mention count for nothing", () => {
    const p = post({ replies: [{ by: "other", text: "Just put them in Jira." }] });
    expect(meets(p, condition)).toMatchObject({ other: true });
    expect(judge(p, ask("I keep rebuilding the same screen every week"), NOW, 14, undefined, condition).lane).toBe("research");
  });
});

describe("names the idea uses that no list knows", () => {
  it("takes a name the plan step read, only when the idea really says it", () => {
    expect(named("turn notes into linear issues")).toEqual([]);
    expect(named("turn notes into linear issues", ["Linear"])).toEqual(["Linear"]);
    expect(named("turn notes into linear issues", ["linear"])).toEqual([]);
    expect(named("Ninety rocks from meeting notes", ["Ninety"])).toEqual(["Ninety"]);
    expect(named("turn notes into linear issues", ["Asana"])).toEqual([]);
    expect(named("turn notes into linear issues", ["notes", "issues"])).toEqual([]);
    expect(named("turn notes into jira tickets", ["Jira"])).toEqual(["Jira"]);
    // The reviewer's case: a plan that returns an ordinary word first must not make it the premise.
    expect(named("A tool that turns meeting notes into Jira tickets", ["meeting", "Meeting", "Turns", "Jira"])).toEqual(["Jira"]);
    expect(named("turn meeting notes into linear issues", ["Meeting", "Linear"])).toEqual(["Linear"]);
  });
  it("lets the headline check catch a claim about that name", () => {
    expect(unbacked("They want Linear issues", "turn notes into linear issues", [post()], ["Linear"])).toBe("Linear");
    expect(unbacked("They want Linear issues", "turn notes into linear issues", [post({ text: "Our team lives in Linear." })], ["Linear"])).toBeUndefined();
  });
});

describe("leaving a tool is not complaining about it", () => {
  const cases: [string, "uses" | "against"][] = [
    ["We switched from Jira to Linear.", "against"], ["We replaced Jira with Linear.", "against"], ["We used to use Jira but moved on.", "against"],
    ["We migrated off Jira last year.", "against"], ["We cancelled our Jira subscription.", "against"], ["Jira? Gone.", "against"],
    ["We stopped using Jira.", "against"], ["We never want Jira tickets.", "against"], ["We don't use Jira.", "against"], ["We use Linear instead of Jira.", "against"],
    ["We don't have time to update Jira after every meeting.", "uses"], ["I hate updating Jira tickets.", "uses"], ["We use Jira and I hate it.", "uses"],
    ["We never fill in Jira.", "uses"], ["Not only Jira but Confluence too.", "uses"], ["They never stopped forcing us to use Jira.", "uses"],
    ["We replaced Linear with Jira.", "uses"], ["We switched from Linear to Jira.", "uses"], ["We use Jira, but I don't trust the notes.", "uses"],
    ["I left my job, we use Jira now.", "uses"], ["Everything ends up in Jira.", "uses"], ["We already use Jira.", "uses"],
  ];
  it.each(cases)("%s → %s", (text, want) => {
    const s = stanceOn(post({ text }), ["Jira"]);
    expect(s.uses ? "uses" : s.against ? "against" : "none").toBe(want);
  });
});
