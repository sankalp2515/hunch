import { Renderer } from "@openuidev/react-lang";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import demo from "../fixtures/demo.json" with { type: "json" };
import { HuntCtx, type HuntContext } from "../src/openui/context";
import { library } from "../src/openui/library";
import type { Post } from "../src/openui/types";

const posts = (demo.events as { posts?: Post[] }[]).find((e) => e.posts)!.posts!;
const jira = demo.followups.find((f) => /Jira/.test(f.ask))!;
const ctx = (over: Partial<HuntContext> = {}): HuntContext => ({
  posts: Object.fromEntries(posts.map((p) => [p.id, p])), asOf: Date.parse(demo.at), asks: demo.followups.map((f) => f.ask), seen: null,
  threads: {}, update: () => {}, selection: null, select: () => {}, lifted: null, setLifted: () => {}, views: new Set(["talk"]), busy: false,
  search: () => {}, editSearch: () => {}, ...over,
});
/** The screen as text, the way a judge reads it. */
const screen = (program: string, streaming = false, over: Partial<HuntContext> = {}) =>
  renderToStaticMarkup(h(HuntCtx.Provider, { value: ctx(over) }, h(Renderer, { library, response: program, isStreaming: streaming }))).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/\s+/g, " ");
const merged = (patch: string) => {
  const names = new Set(patch.split("\n").map((l) => l.split("=")[0].trim()));
  return [...demo.program.split("\n").filter((l) => !names.has(l.split("=")[0].trim())), ...patch.split("\n")].join("\n");
};

describe("the recorded Jira screen", () => {
  it("never says the writers want Jira, settled or while streaming", () => {
    const lines = demo.program.split("\n");
    for (let i = 1; i <= lines.length; i++) {
      const text = screen(lines.slice(0, i).join("\n"), i < lines.length);
      expect(text).not.toMatch(/sent to Jira/);
      expect(text).not.toMatch(/trust AI to create Jira/);
    }
  });
  it("opens with the problem, the premise and one test", () => {
    const text = screen(demo.program);
    expect(text).toMatch(/3 posts describe the problem in the writer's own words\. None of the 3 mentions Jira\./);
    expect(text).toMatch(/Check Jira fit 0 of 3 mention it/);
    expect(text).toMatch(/Still unknown Where does this work go for them today\?/);
  });
  it("after the check, says who moved and why, and what each mentions", () => {
    const text = screen(merged(jira.patch));
    expect(text).toMatch(/None of the 3 mentions Jira, so all 3 moved to research/);
    expect(text).toMatch(/Mentions Bluedot/);
    expect(text).toMatch(/Mentions Ninety/);
    expect(text).not.toMatch(/instead/i);
    expect(text).toMatch(/Ask about their current workflow/);
    expect(text).toMatch(/where did the work end up, and what got lost\?/);
  });
  it("keeps three people when the founder showed everyone", () => {
    const text = screen(merged(jira.patch), false, { lifted: "mentions Jira" });
    expect(text).toMatch(/Ask how their work goes today, not about Jira/);
    expect(text).toMatch(/Worth asking 3/);
  });
});

describe("an author who left the idea's tool", () => {
  const at = Date.parse("2026-12-19T08:00:00Z");
  const mk = (id: string, text: string): Post => ({ id, source: "reddit", title: "Losing action items after meetings", text, url: `https://www.reddit.com/comments/${id}x/`, community: "r/pm", date: new Date(at - 2 * 86_400_000).toISOString(), comments: 0, replies: [] });
  const two = [mk("r1", "We stopped using Jira because the tickets were a mess. I still lose action items after every standup."), mk("r2", "I still lose action items after every client call and nobody owns them.")];
  const base = `root = Hunt("A tool that turns meeting notes into Jira tickets", [talk])
$view = "talk"
$days = 14
talk = View("talk", $view, [decision, recency, inbox])
decision = Decision("r2", "Ask these two how they track action items", "Both lose action items after meetings.", "Whether they track them anywhere today")
recency = Recency($days)
inbox = Inbox([t1, t2], $days)
t1 = Thread("r1", "ask", "Team lead", "Loses action items.", "I still lose action items after every standup", "", "open", "What happened last time?")
t2 = Thread("r2", "ask", "Consultant", "Loses action items.", "I still lose action items after every client call", "", "open", "What happened last time?")`;
  const over = { posts: Object.fromEntries(two.map((p) => [p.id, p])), asOf: at, asks: null };
  it("is counted as against, not as a mention", () => {
    expect(screen(base, false, over)).toMatch(/Check Jira fit 0 of 2 mention it, 1 against/);
  });
  it("is never the one to start with under the Jira check", () => {
    const text = screen(base.replace("inbox = Inbox([t1, t2], $days)", 'inbox = Inbox([t1, t2], $days, only)\nonly = Only("mentions Jira", ["Jira"])'), false, over);
    expect(text).not.toMatch(/Start with: Team lead/);
    expect(text).not.toMatch(/Fits “mentions Jira”/);
    expect(text).toMatch(/one writer turned against it/);
    expect(text).toMatch(/They wrote against Jira, so it moved to research/);
  });
});
