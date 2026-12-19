import demo from "../../fixtures/demo.json";
import type { Post, ReceiptLine } from "../openui/types";
import { backs, probe, tools } from "../evidence";

/** Everything on the landing page comes from one real recorded hunt, so no figure or quote is written by hand. */
type Event = { t?: string; line?: ReceiptLine; posts?: Post[]; text?: string };
const events = demo.events as Event[];

export const idea = demo.hunch;
export const recordedAt = demo.at;
export const program = demo.program;
export const fresh = demo.fresh as unknown as Post[];
export const posts: Post[] = events.find((e) => e.posts)?.posts ?? [];
export const receipt: ReceiptLine[] = events.filter((e) => e.line).map((e) => e.line!);
export const asks: string[] = demo.followups.map((f) => f.ask);

const runs = receipt.filter((l) => l.step === "run");
export const monidCalls = runs.length;
export const monidCost = runs.reduce((s, l) => s + (l.cost ?? 0), 0);
/** Everything below is for the first answer only, the screen the hero replays. Follow-ups run their own searches and AI steps. */
export const aiSteps = receipt.filter((l) => l.step === "model" && l.ok).length;
export const kept = posts.length;
export const found = Number(/Found (\d+) posts/.exec(events.map((e) => e.text ?? "").join(" "))?.[1] ?? posts.length);
export const read = posts.filter((p) => p.replies?.length).length;

/** The headline before and after the founder asked for people who mention Jira. */
const decision = (src: string) => {
  const m = /Decision\("[^"]*",\s*"([^"]+)",\s*"([^"]+)",\s*"([^"]+)"\)/.exec(src);
  return m ? { title: m[1], why: m[2], unknown: m[3] } : null;
};
const jira = demo.followups.find((f) => /jira/i.test(f.ask));
export const before = decision(demo.program)!;
export const after = decision((jira as { patch?: string } | undefined)?.patch ?? "") ?? before;
export const jiraAsk = jira?.ask ?? "Show only people who mention Jira";

/** Figures from `npm run measure` across every recorded hunt (docs/measurement.md). */
export const measured = { hunts: 22, exact: 173, quotes: 178, dropped: 29, suggested: 78, moneyDropped: 94, moneyClaims: 118, average: 0.0109 };

/** Thread lanes the model proposed and the checks kept, by post id. */
export const lanes: Record<string, "ask" | "challenge" | "research"> = Object.fromEntries(
  [...demo.program.matchAll(/Thread\("(\w+)",\s*"(ask|challenge|research)"/g)].map((m) => [m[1], m[2] as "ask" | "challenge" | "research"]),
);
/** The exact words each kept thread is cited for. */
export const quotes: Record<string, string> = Object.fromEntries(
  [...demo.program.matchAll(/Thread\("(\w+)",\s*"\w+",\s*"([^"]*)",\s*"[^"]*",\s*"([^"]*)"/g)].map((m) => [m[1], m[3]]),
);
export const who: Record<string, string> = Object.fromEntries(
  [...demo.program.matchAll(/Thread\("(\w+)",\s*"\w+",\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]),
);
export const postById = Object.fromEntries(posts.map((p) => [p.id, p]));

/** The Jira check, worked out by the app's own rules: who describes the problem, who names Jira, and what they name instead. */
const shortlist = Object.keys(lanes).filter((id) => lanes[id] === "ask").flatMap((id) => postById[id] ?? []);
export const askers = shortlist.length;
export const jiraMentions = shortlist.filter((p) => backs(p, "Jira")).length;
export const instead = shortlist.flatMap((p) => tools(p, ["Jira"]));
export const discovery = probe(quotes[shortlist[0]?.id ?? ""]);

/** The research note the app copies for this recording, built from the same rules and words. */
export const note = [
  `Hunch research note: ${idea}`,
  `Scope: these results only, as of ${recordedAt.slice(0, 10)}.`,
  `Problem: ${askers} posts describe it in the writer's own words.`,
  `Unresolved premise: Jira. ${jiraMentions} of ${askers} mention it.`,
  ...shortlist.map((p) => `- ${who[p.id]}: “${quotes[p.id]}”`),
  `Next question, for ${who[shortlist[0]?.id ?? ""]}:`,
  discovery,
];
