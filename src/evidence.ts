import type { Lane, Post } from "./openui/types.js";

/** A reply lands best while the problem is fresh. The founder can widen this on the page. */
export const DEFAULT_WINDOW = 14;
const DAY = 86_400_000;
/** Servers' clocks differ a little. Anything further ahead is a bad date, not a fresh post. */
const CLOCK_SLIP = 3_600_000;

/** Whole days between a post and `asOf`. Undefined for a missing, unreadable or future date. */
export function ageDays(date: string | undefined, asOf: number): number | undefined {
  const t = date ? Date.parse(date) : NaN;
  if (!Number.isFinite(t) || t > asOf + CLOCK_SLIP) return undefined;
  return Math.max(0, Math.floor((asOf - t) / DAY));
}

export type Where = "title" | "post" | "author-reply" | "reply";
export interface Found {
  /** The whole sentence around the quote, so cropping can't hide a "never". */
  text: string;
  /** The part the model quoted, as positions in `text`. */
  from: number;
  to: number;
  where: Where;
}

/** Letters and digits only, with a map back to the original, so quote marks, dashes and markdown don't matter. */
function flatten(s: string): { flat: string; at: number[] } {
  let flat = "";
  const at: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i].toLowerCase();
    if (/[\p{L}\p{N}]/u.test(c)) {
      flat += c[0];
      at.push(i);
    }
  }
  return { flat, at };
}

const REACH = 150;
/** A full stop, or a line break, which is how lists and most Reddit posts end a thought. */
const isEnd = (s: string, i: number) => s[i] === "\n" || /[.!?]/.test(s[i]) && (i + 1 >= s.length || /[\s"'’”)]/.test(s[i + 1]));

/** Grows a span to the sentences it sits in, or to a word break when the writer uses no full stops. */
function sentence(s: string, from: number, to: number): { text: string; from: number; to: number } {
  let a = from;
  while (a > 0 && from - a < REACH && !(isEnd(s, a - 1) || (/\s/.test(s[a - 1]) && a > 1 && /[.!?"'’”)]/.test(s[a - 2]) && isEnd(s, a - 2)))) a--;
  let b = to;
  if (!isEnd(s, b - 1)) while (b < s.length && b - to < REACH && !isEnd(s, b - 1)) b++;
  const cutStart = a > 0 && from - a >= REACH;
  const cutEnd = b < s.length && b - to >= REACH;
  if (cutStart) while (a < from && !/\s/.test(s[a - 1])) a++;
  if (cutEnd) while (b > to && !/\s/.test(s[b])) b--;
  while (a < from && /\s/.test(s[a])) a++;
  while (b < s.length && /["'’”)]/.test(s[b])) b++;
  const lead = cutStart ? "…" : "";
  return { text: lead + s.slice(a, b).trimEnd() + (cutEnd ? "…" : ""), from: from - a + lead.length, to: to - a + lead.length };
}

function slice(source: string, quote: string): Omit<Found, "where"> | null {
  const want = flatten(quote).flat;
  if (want.length < 8) return null;
  const { flat, at } = flatten(source);
  const i = flat.indexOf(want);
  return i < 0 ? null : sentence(source, at[i], at[i + want.length - 1] + 1);
}

/**
 * Finds the model's quote in the post it cites and returns the post's own words.
 * Null when those words are not there, so a made-up or reworded quote can never reach the page.
 */
export function locate(post: Post, quote: string | undefined): Found | null {
  if (!quote) return null;
  const parts: [string, Where][] = [
    [post.text, "post"],
    [post.title, "title"],
    ...(post.replies ?? []).map((r): [string, Where] => [r.text, r.by === "author" ? "author-reply" : "reply"]),
  ];
  for (const [text, where] of parts) {
    const hit = text ? slice(text, quote) : null;
    if (hit) return { ...hit, where };
  }
  return null;
}

/**
 * The post a quote really comes from. Models sometimes cite the right words under the wrong number,
 * so when the cited post doesn't have them and exactly one other does, that one is the source.
 */
export function sourceOf(posts: Record<string, Post>, cited: string, quote: string | undefined): Post | undefined {
  const post = posts[cited];
  if (post && locate(post, quote)) return post;
  const others = Object.values(posts).filter((p) => !p.sameAs && locate(p, quote));
  return others.length === 1 ? others[0] : post;
}

/** Everything the person who started the thread wrote, oldest first. */
const ownWords = (post: Post): string[] => [post.title, post.text, ...(post.replies ?? []).filter((r) => r.by === "author").map((r) => r.text)].filter(Boolean);
const sentences = (s: string) => s.split(/(?<=[.!?]["'’”)]?)\s+|\n+/).filter(Boolean);

/** Someone presenting their own thing is a peer or a competitor, not a person to interview about a need. */
const PROMO = /^(show hn|launch hn)\b|\b(i|we)(['’]ve| have| just)?\s+(just\s+)?(built|made|created|launched|released|shipped|open[- ]sourced)\b|\b(introducing|my new (app|tool|library))\b/i;
const THING = "(app|tool|library|sdk|framework|saas|platform|product|startup|extension|plug-?in|package|engine|service|api)";
const MAKER = new RegExp(`\\b(i|we)(['’](ve|m|re)| have| am| are)?\\s+(just\\s+|currently\\s+|also\\s+)?(built|made|created|launched|released|shipped|building|maintain|run|sell|founded)\\b[^.?!]{0,60}\\b${THING}\\b|\\bmy ${THING}\\b`, "i");
const SELLS = /\b(our|my) (pricing|paid (plan|tier)|customers|landing page|waitlist)\b|\b(sign up|try it|check it out|early access|free trial|we offer|i offer|use code)\b/i;

/** True when the author says they make something in this space. They can still have the problem, so it is a flag, not a verdict. */
export const makes = (post: Post) => ownWords(post).some((t) => MAKER.test(t));

const SOLVED = /\b(that|this|it|which)( has| have)? (just |finally |actually )?(worked|fixed it|solved it|did the trick)\b|\b(problem|issue) (is )?(solved|fixed|resolved)\b|\b(solved|fixed|sorted) (it|now|this)\b|\b(update|edit)\W{1,4}(solved|fixed|resolved|they paid|got paid)\b|\bended up (using|going with|switching to)\b/i;
const NOT_SOLVED = /\b(not|never|hasn['’]?t|haven['’]?t|didn['’]?t|isn['’]?t|until|if|would|hope)\b/i;

/** The author's own sentence saying the problem is over, from the post or a later reply. */
export function solvedLine(post: Post): string | undefined {
  return ownWords(post).slice(1).flatMap(sentences).find((s) => s.length < 400 && SOLVED.test(s) && !NOT_SOLVED.test(s));
}

/** The model sometimes calls a maker "worth asking" while describing them as one. Its own words settle it. */
const RIVAL = /^\W*(founder|builder|maker|creator|developer|author|vendor) (of|showing|testing|launching|pitching|selling|promoting|building)\b|\b(already )?(built|shipped|launched|sells|selling) (the|this|a very|almost the|nearly the)( exact| same| very)? (idea|thing|product|tool)\b|\b(a|direct) competitor\b/i;

/** Why a founder may rule someone out. Their word beats the model and the checks. */
export const RULED_OUT = { solved: "Already solved", selling: "Selling something", different: "Different problem" } as const;
export type RuledOut = keyof typeof RULED_OUT;

/** A condition the founder set, such as "only people who mention Jira". `words` are what would show it. */
export interface Only { label: string; words: string[] }

export const says = (text: string, word: string) => {
  const w = word.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A whole word, or its plural: "Jira" and "Jiras", never "Jirathon".
  return w.length > 1 && new RegExp(`(^|[^\\p{L}\\p{N}])${w}(?:e?s)?(?![\\p{L}\\p{N}])`, "iu").test(text);
};

/**
 * Leaving a tool is not complaining about it. "We switched from Jira", "we dumped Jira", "we're off Jira" and
 * "we don't use Jira" say the writer is not a user. "I hate updating Jira" and "we never fill in Jira" are users in pain,
 * often the best people to ask, so they count. Each pattern sits next to the name, so a "not" elsewhere in the sentence
 * never turns a user into a leaver, and each mention in a sentence is judged on its own.
 */
const esc = (w: string) => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The name itself, never its possessive: "we don't use Jira's AI features" is about a feature, not Jira. */
const NAME = (w: string) => `${esc(w)}(?:e?s)?(?![\\p{L}\\p{N}'’])`;
/** Up to three words between a verb and the name, but never "to" or "with": "replaced Linear with Jira" kept Jira. */
const FILL = "(?:(?!(?:to|with|by|into|onto|for|and|but|from)\\s)[\\p{L}\\p{N}'’]+\\s+){0,3}?";
/** "We haven't stopped using Jira" and "I never left Jira" are users. */
const NOT_BEFORE = "(?<!\\b(?:never|not|haven['’]?t|hasn['’]?t|didn['’]?t|can['’]?t|let (?:us|me))\\s)";
/** "Our clients don't use Jira" says nothing about the writer. */
const SOMEONE_ELSE = "(?<!\\b(?:clients|customers|devs|developers|engineers|they|management|boss|wish we|wish i|if we|if i)\\s)";
const LEAVES = (w: string) => [
  `${NOT_BEFORE}\\b(?:stopped|quit|ditched|dumped|dropped|abandoned|killed|uninstalled|cancell?ed|left|leaving|replaced|outgrew|got rid of|moved on from|instead of|used to use|refuse to use|refused to use|no longer (?:use|using|on|need|pay for))\\s+${FILL}(?:our |the |my )?${NAME(w)}`,
  `${NOT_BEFORE}\\b(?:switch\\w*|mov\\w*|migrat\\w*|went|came|got|get|getting)\\s+(?:[\\p{L}'’]+\\s+){0,3}?(?:off|away from|from|out of)\\s+(?:our |the |my )?${NAME(w)}`,
  `(?:['’]re|\\bare|\\bam|\\bwere|\\bwas)\\s+(?:not on|off|done with|no longer on)\\s+${NAME(w)}`,
  `${SOMEONE_ELSE}\\b(?:don['’]?t|do not|doesn['’]?t|does not|never|won['’]?t|will never|have never|not)\\s+(?:even\\s+|had to\\s+|been\\s+)?(?:use|using|used|want|need|touch|on)\\s+(?:our |the |any )?${NAME(w)}(?!\\s+(?:properly|correctly|right|well|enough|much))`,
  `\\b${NAME(w)}[^.!?]{0,60}?\\b(?:so|and|but)\\s+(?:we|i)\\s+(?:dropped|ditched|dumped|killed|left|cancell?ed|uninstalled|replaced|got rid of|stopped using)\\s+it\\b`,
  `\\bused\\s+${NAME(w)}\\s+(?:before|until)\\b`,
].map((src) => new RegExp(src, "giu"));
/** "Jira? Never again." splits into two sentences, so these short forms are read across the author's whole text. */
const GONE = (w: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${NAME(w)}\\W{0,4}\\b(?:is |was |['’]s )?(?:gone|dead to (?:me|us)|history|never again)\\b`, "iu");

/** Whether one sentence uses the name, only leaves it, or doesn't name it. Each mention is judged on its own. */
function sentenceStance(s: string, w: string): "uses" | "against" | null {
  const at = [...s.matchAll(new RegExp(`(?:^|[^\\p{L}\\p{N}])(${esc(w)}(?:e?s)?)(?![\\p{L}\\p{N}])`, "giu"))].map((m) => (m.index ?? 0) + m[0].length - m[1].length);
  if (!at.length) return null;
  const spans = LEAVES(w).flatMap((re) => [...s.matchAll(re)].map((m) => [m.index ?? 0, (m.index ?? 0) + m[0].length] as const));
  return at.some((i) => !spans.some(([a, b]) => i >= a && i < b)) ? "uses" : "against";
}

/**
 * How the author's own words stand on a word: they use or want it, they left or refuse it, or they never name it.
 * A user who complains still counts as a user. A sentence where the author leaves wins over a passing mention,
 * and a title never outweighs the body: "Jira alternatives?" over "We dropped Jira last month" is a leaver.
 */
export function stanceOn(post: Post, words: string[]): { uses?: string; against?: string } {
  const body = [post.text, ...(post.replies ?? []).filter((r) => r.by === "author").map((r) => r.text)].filter(Boolean);
  const all = [post.title, ...body].join(" ");
  const gone = words.find((w) => GONE(w).test(all));
  let uses: string | undefined;
  let against: string | undefined;
  for (const s of [...body.flatMap(sentences), ...sentences(post.title ?? "")]) {
    for (const w of words) {
      const st = sentenceStance(s, w);
      if (st === "against" || (st && gone === w)) against ??= s;
      else if (st === "uses") uses ??= s;
    }
  }
  return against ? { against } : { uses };
}

/**
 * The author's own sentence that meets the condition, or who else does. Only the author's words can meet it,
 * and a sentence that turns against it ("we stopped using Jira") is kept apart as `against`, never as proof.
 */
export function meets(post: Post, only: Only): { proof?: string; against?: string; other: boolean } {
  const { uses, against } = stanceOn(post, only.words);
  const hit = (t: string) => only.words.some((w) => says(t, w));
  return { proof: uses, against, other: !uses && !against && (post.replies ?? []).some((r) => r.by === "other" && hit(r.text)) };
}

/**
 * What an idea names, such as Jira in "turns meeting notes into Jira tickets". That part is the founder's premise:
 * a thread can show the problem and still say nothing about it, so it is checked on its own.
 */
export function named(idea: string, extra: string[] = []): string[] {
  // A capital inside the idea is a name. At the start, or typed in lowercase, only a known tool counts, so "Sync" or "notes" never do.
  // An idea typed in Title Case ("A Tool That Turns Meeting Notes Into Jira Tickets") has no telling capitals: only known names count.
  const long = (idea.match(/\p{L}{4,}/gu) ?? []);
  const titled = long.length >= 4 && long.filter((w) => /^\p{Lu}/u.test(w)).length / long.length >= 0.75;
  // Short all-caps words are roles or acronyms ("PMs", "GPT"), not the product the idea depends on.
  const capitals = titled ? [] : (idea.match(/(?<=\S\s+)[A-Z][\p{L}\p{N}+#.-]+/gu) ?? []).map((w) => w.replace(/[.]+$/, "")).filter((w) => w.length > 2 && !/^[A-Z]{2,4}s?$/.test(w) && !/^(App|Apps)$/.test(w) && !NOT_A_TOOL.test(w) && !NOT_A_NAME.test(w));
  const known = (idea.match(/[\p{L}\p{N}+#.-]+/gu) ?? []).map((w) => w.replace(/[.]+$/, "")).flatMap((w) => KNOWN.find((k) => k.toLowerCase() === w.toLowerCase()) ?? []);
  // Names the plan step read in the idea, such as "linear" in "notes into linear issues". Kept only when the idea really says them.
  // A product name is written as a name: "Linear", not "meeting". Ordinary words the plan step sometimes returns never count.
  // One word, written as a name, never a plural like "Standups" or "Refunds" unless it is a known tool.
  const read = extra.map((w) => w.trim()).filter((w) => w.length > 2 && w.length < 40 && /^[\p{Lu}\p{N}][\p{L}\p{N}.+#-]*$/u.test(w) && (!/[^s]s$/i.test(w) || KNOWN.some((k) => k.toLowerCase() === w.toLowerCase())) && says(idea, w) && !NOT_A_TOOL.test(w));
  const order = (w: string) => idea.toLowerCase().indexOf(w.toLowerCase());
  const fix = (w: string) => KNOWN.find((k) => k.toLowerCase() === w.toLowerCase()) ?? w;
  // What the idea itself shows comes first, so the plan step's reading can never push "Jira" aside.
  const seen = new Set<string>();
  const once = (ws: string[]) => ws.map(fix).filter((w) => !seen.has(w.toLowerCase()) && !!seen.add(w.toLowerCase()));
  return [...once([...known, ...capitals]).sort((a, b) => order(a) - order(b)), ...once(read).sort((a, b) => order(a) - order(b))];
}
/** Words an idea uses that are never a product, whatever a model says. */
const NOT_A_TOOL = /^(ai|api|sdk|ui|ux|llm|apps?|tools?|notes?|tickets?|tasks?|issues?|meetings?|turns?|into|onto|from|with|for|team|people|users?|founders?|teams? of|data|email|emails|chat|calls?|docs?|files?|reports?|invoices?|clients?|customers?|projects?|items?|actions?|summaries|summary|platform|software|service|dashboard|assistant|agent|bot|gen|wrapper|standups?|refunds?|budgeting|tool that)$/i;

/** Tools a founder may type in lowercase or first, as in "jira tickets from notes". Words that are also ordinary English (Linear, Teams, Zoom) count only when capitalised mid-idea. */
const KNOWN = ["Jira", "Asana", "Trello", "Notion", "Slack", "Confluence", "ClickUp", "Airtable", "GitHub", "GitLab", "Salesforce", "HubSpot", "Shopify", "Stripe", "QuickBooks", "Xero", "Zapier", "Figma", "Excel", "Discord", "WhatsApp", "Gmail", "Outlook", "Calendly", "Monday.com", "Basecamp", "Webflow", "WordPress"];

/** The author's own words name it without turning against it. */
export const backs = (post: Post, word: string) => !!stanceOn(post, [word]).uses;

/** The author's own words name it only to turn against it. */
export const rejects = (post: Post, word: string) => !!stanceOn(post, [word]).against && !backs(post, word);

/** The author's own sentence that names it without turning against it. A mention is the most it shows, never demand. */
export function mentionOf(post: Post, word: string): string | undefined {
  return stanceOn(post, [word]).uses;
}

/**
 * A word from the idea that the model's text uses while none of these authors names it, or only to turn against it.
 * Then the text speaks for them, and the screen says so instead.
 */
export function unbacked(text: string, idea: string, posts: Post[], extra: string[] = []): string | undefined {
  return named(idea, extra).find((w) => says(text, w) && !posts.some((p) => mentionOf(p, w)));
}

const NOT_A_NAME = /^(I|I'm|I’m|I'd|I’d|I've|I’ve|AI|The|This|That|That's|That’s|These|Those|It|It's|It’s|There|What|What's|What’s|Which|Who|When|Where|Why|How|My|Our|We|You|They|He|She|Everyone|Someone|Anyone|Nobody|Nothing|Everything|Any|Has|Have|Do|Does|Did|And|But|So|Or|For|If|Ideally|Half|A|An|Also|Just|Then|Now|Yes|No|Thanks|Edit|Update|Reddit|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)$/;

/**
 * Tools an author names in their own words, such as "we use Ninety" or "Bluedot has both": where their work goes today.
 * A capital inside a sentence counts. One that starts a sentence counts only when it is doing something ("Bluedot has").
 */
export function tools(post: Post, skip: string[] = []): string[] {
  return toolLines(post, skip).map((t) => t.name);
}
/** Each tool an author names, with the sentence it is in, so the screen can quote it rather than read use into it. */
export function toolLines(post: Post, skip: string[] = []): { name: string; sentence: string }[] {
  const out = new Map<string, string>();
  for (const s of ownWords(post).flatMap(sentences)) {
    for (const m of s.matchAll(/(^|[\s(“"'])([A-Z][\p{L}\p{N}]*[\p{L}\p{N}])(?=[\s,.;:!?)”"']|$)/gu)) {
      const word = m[2];
      const at = (m.index ?? 0) + m[1].length;
      const first = /^[\s“"'(]*$/.test(s.slice(0, at));
      if (NOT_A_NAME.test(word) || (word.length < 3 && word === word.toUpperCase())) continue;
      if (first && !/^\s+(has|is|does|lets|works|keeps|makes|gives|helps)\b/.test(s.slice(at + word.length))) continue;
      if (!skip.some((k) => k.toLowerCase() === word.toLowerCase()) && !out.has(word)) out.set(word, s);
    }
  }
  return [...out].slice(0, 3).map(([name, sentence]) => ({ name, sentence }));
}

/** One question that finds out where the work goes today, without naming the founder's answer for them. */
export function probe(said: string | undefined): string {
  const s = (said ?? "").replace(/[.!?\s]+$/, "");
  const clause = s.length > 100 ? s.split(/,\s+|;\s+|\s+then\s+/)[0] : s;
  const lead = clause && clause.length <= 100 ? `You wrote “${clause}”. ` : "";
  return `${lead}The last time that happened, where did the work end up, and what got lost?`;
}

/** "My sales lead asked" is about somebody else, so the writer must not be introduced as the sales lead. */
export function introduce(post: Post, text: string): string {
  const all = ownWords(post).join("\n");
  for (const m of all.matchAll(/\b(?:my|our)\s+((?:[a-z]+\s+){0,2}?(?:lead|manager|boss|director|assistant|ceo|cto|founder|pm|owner|client|customer|accountant|developer|designer|engineer|colleague|coworker|team lead))\b/gi)) {
    const role = m[1].replace(/\s+/g, " ");
    const own = new RegExp(`\\b(i'm|i’m|i am|as|me as|i work as|working as)\\s+(a|an|the|our)\\s+([a-z]+\\s+){0,2}${role}\\b`, "i");
    if (own.test(all)) continue;
    text = text.replace(new RegExp(`\\b${role}\\b(?!['’]s)`, "gi"), (r) => (/^[A-Z]/.test(r) ? "Team" : "team"));
  }
  return text;
}

export interface Claim {
  lane: Lane;
  quote?: string;
  /** The model's reading of the replies. */
  state?: "open" | "solved" | "unclear";
  /** The model's own description of the person. Used only to lower a thread it describes as a maker. */
  who?: string;
  why?: string;
}
export interface Ruling {
  lane: Lane;
  /** Why a proposed "ask" was not offered. */
  why?: string;
  /** The author's words behind `why`, when there are some. */
  proof?: string;
  /** The founder ruled it out, so they can undo it. */
  byFounder?: boolean;
  /** It left because of the founder's condition. */
  unmet?: boolean;
}

/**
 * Decides whether a thread may be offered as worth asking. The model can lower a thread itself,
 * but only facts from the fetched post can raise one, so a weak match never becomes a prospect by wording.
 */
export function judge(post: Post, claim: Claim, asOf: number, window = DEFAULT_WINDOW, ruledOut?: RuledOut, only?: Only): Ruling {
  if (claim.lane !== "ask") return { lane: claim.lane };
  if (ruledOut) return { lane: "research", why: `You ruled this out: ${RULED_OUT[ruledOut].toLowerCase()}.`, byFounder: true };
  const down = (why: string, proof?: string): Ruling => ({ lane: "research", why, proof });
  if (only) {
    const m = meets(post, only);
    if (!m.proof && m.against) return { ...down(`The author wrote against it, so they don't fit "${only.label}".`, m.against), unmet: true };
    if (!m.proof) return { ...down(m.other ? `Someone else in the thread fits "${only.label}", but the author's own words don't show it.` : `Nothing the author wrote shows "${only.label}".`), unmet: true };
  }
  const solved = solvedLine(post);
  if (solved) return down("The author has since written that it's sorted.", solved);
  if (claim.state === "solved") return down("The author's replies read as if they have what they needed. Check the thread.");
  const found = locate(post, claim.quote);
  if (!found) return down("No matching words in the post to back this up.");
  if (found.where === "reply") return down("The quote is from someone else in the thread, not the person who posted.");
  if (PROMO.test(post.title)) return down("They're presenting something they made.");
  if (RIVAL.test(claim.who ?? "") || RIVAL.test(claim.why ?? "")) return down("They already make something like this. A peer or a competitor, not someone with the problem.");
  if (post.closed) return down("The thread no longer takes replies.");
  const age = ageDays(post.date, asOf);
  if (age === undefined) return down("No usable date, so we can't tell if it's still live.");
  if (age > window) return down(`${age} days old, outside your ${window}-day window.`);
  return { lane: "ask" };
}

/** A money amount stated in the words themselves. */
const AMOUNT = /(?:\b\d[\d,]*(?:\.\d+)?\s?(?:\/|a |per )\s?(?:year|yr|month|mo|user|seat)\b)|(?:[$€£₹]\s?\d[\d.,]*(?:\s?[kKmM]\b)?)|(?:\b\d[\d.,]*\s?[$€£₹])|(?:\b\d[\d.,]*\s?(?:usd|eur|gbp|inr|dollars|euros|pounds|bucks)\b)/gi;
const I = "\\b(i|we)(['’](d|ll|m|re|ve)| would| will| am| are| have| was| were)?\\b";
/** The writer says they would pay. */
const WILLING = new RegExp(`${I}[^.?!]{0,30}\\b(happily|gladly|happy to|willing to|ready to|prepared to|would|['’]d|will)?\\s*(pay|buy|subscribe|spend)\\b|\\b(wouldn|don)['’]?t mind (pay|spend)ing\\b|\\btake my money\\b|\\b(have|got) (a |the |some )?budget\\b|\\b(my|our) budget (is|for|of)\\b`, "i");
const CONDITIONAL = /\b(would|will|['’]d|['’]ll|happy to|willing to|ready to|prepared to|gladly|mind (pay|spend)ing|take my money|budget)\b/i;
/** The writer says they pay, or paid, for something. */
const PAYING = new RegExp(`${I}[^.?!]{0,40}\\b(paying|paid|pay|spending|spent|spend|subscribed|bought)\\b|(^|[.!?;,]\\s*)(already |still |currently |was |been |am )?(paying|paid|spending|spent)\\b|\\b(costs?|costing|charged|charges|charging) (me|us)\\b|\\b(my|our) [^.?!]{0,30}\\b(subscription|bill|cost|plan)\\b|${I} (have|got) (a|the) [^.?!]{0,30}\\b(subscription|plan)\\b`, "i");
const REFUSES = /\b(never|not|no|won['’]?t|wouldn['’]?t|don['’]?t|can['’]?t|cannot|haven['’]?t|hasn['’]?t|rather not|without|refuse to|stopped|cancell?(ed|ing)?|too (expensive|much))\b/i;
/** "Don't want to pay $150" is a refusal, even though it names a price. */
const WONT = /\b(never|not|won['’]?t|wouldn['’]?t|don['’]?t|can['’]?t|cannot|refuse to|rather not|no way)\b[^.?!,;]{0,24}\b(pay|spend|buy|subscribe|afford)\b/i;
const DOUBLE_NO = /\b(wouldn|don)['’]?t mind\b/i;
const FREE = /\b(free|open[- ]source|foss|self[- ]host(ed)?|spreadsheet|excel|google sheets?|by hand|manually|script|diy|built[- ]in|no cost)\b/i;
const MONEY_WORDS = /\b(pay|paying|paid|afford|spend on|price|pricing|subscription|budget|per month|a month|\/mo|per user|per seat)\b/i;

export const amounts = (s: string) => (s.match(AMOUNT) ?? []).map((a) => a.replace(/\s/g, "").replace(/[.,]+$/, "").toLowerCase());

export type MoneyKind = "budget" | "spend" | "free";
/** Hours spent on a problem are a real cost, but not money. */
const TIME = new RegExp(`${I}[^.?!]{0,40}\\b(spend|spending|spent|waste|wasting|wasted)\\b[^.?!]{0,30}\\b(hours?|minutes|mins|days?|weeks?|time|evenings?|weekends?)\\b|\\b(takes?|took|costs?) (me|us)\\b[^.?!]{0,24}\\b(hours?|minutes|days?|weeks?|time)\\b`, "i");

/** What one sentence says about its writer's money. Questions and refusals say nothing in favour. */
function stance(t: string): "budget" | "spend" | "time" | "refuses" | "asks" | null {
  if (/\?\s*["'’”)]*…?$/.test(t)) return MONEY_WORDS.test(t) || amounts(t).length ? "asks" : null;
  if (TIME.test(t) && !amounts(t).length) return "time";
  const plainly = t.replace(DOUBLE_NO, "");
  if (WONT.test(plainly)) return "refuses";
  const no = REFUSES.test(plainly);
  if (WILLING.test(t) && CONDITIONAL.test(t)) return no ? "refuses" : "budget";
  // "My plan" alone can be about a diary, so paying needs a price or a word for paying.
  if (PAYING.test(t)) return no && !amounts(t).length ? "refuses" : amounts(t).length || /\b(pay|paid|paying|spen[dt]|subscri|bought|charg)/i.test(t) ? "spend" : null;
  return no && MONEY_WORDS.test(t) ? "refuses" : null;
}

/**
 * Evidence about money, filed by what the whole sentence says rather than where the model put it.
 * A budget counts only from the person who has the problem. Paying for something today is `spend`,
 * never a promise to buy the founder's idea. Null when the words don't support any of these.
 */
export function moneyProof(post: Post, quote: string | undefined, claimed: MoneyKind): (Found & { kind: MoneyKind }) | null {
  const found = locate(post, quote);
  if (!found) return null;
  const said = stance(found.text);
  if (said === "budget") return found.where === "reply" || SELLS.test(post.text) || PROMO.test(post.title) ? null : { ...found, kind: "budget" };
  if (said === "spend") return { ...found, kind: "spend" };
  // Something people can use instead. Their words must state it, not ask or complain about price.
  return claimed === "free" && (said === null || (said === "refuses" && FREE.test(found.text))) ? { ...found, kind: "free" } : null;
}

/** Why words that look like money evidence don't count. Undefined when they aren't about money, or do count. */
export function moneyMiss(post: Post, quote: string | undefined, claimed: MoneyKind): (Found & { why: string }) | undefined {
  const found = locate(post, quote);
  if (!found || moneyProof(post, quote, claimed)) return undefined;
  const said = stance(found.text);
  const why =
    said === "budget"
      ? found.where === "reply" ? "Said by someone else in the thread, not the person with the problem." : "They are selling or showing their own product."
      : said === "asks" ? "A question about paying, not an answer."
      : said === "time" ? "Time, not money. Worth asking what those hours cost."
      : said === "refuses" ? "They say they can't or won't pay."
      : amounts(found.text).length ? "Names a price, but not that they pay it."
      : undefined;
  return why ? { ...found, why } : undefined;
}

/** What one person has said about their own money, read from their post and their replies only. */
export function moneyOf(post: Post): { kind: "budget" | "spend" | "time"; text: string } | null {
  if (SELLS.test(post.text) || PROMO.test(post.title)) return null;
  const all = ownWords(post).flatMap(sentences).filter((s) => s.length < 400);
  for (const kind of ["budget", "spend", "time"] as const) {
    const text = all.find((s) => stance(s) === kind);
    if (text) return { kind, text };
  }
  return null;
}

const PERIOD = /(?:\/|\bper |\ba |\bevery )\s?(month|mo|year|yr|week|hour|user|seat)\b|\b(month|year|week)ly\b/gi;
const periods = (s: string) => [...s.matchAll(PERIOD)].map((m) => (m[1] ?? m[2]).toLowerCase().replace(/^mo$/, "month").replace(/^yr$/, "year"));

/** The model's own sentence, dropped when it names an amount or a billing period the source does not. */
export const safeNote = (note: string | undefined, source: string): string => {
  if (!note) return "";
  const known = new Set(amounts(source));
  const named = amounts(note);
  if (!named.every((a) => known.has(a))) return "";
  const said = new Set(periods(source));
  return named.length && !periods(note).every((p) => said.has(p)) ? "" : note;
};

const HYPOTHETICAL = /\b(would|could|will) (you|it|that|they|a|an|the|this)\b|\bif (a|an|the|there was a) (tool|app|product|service|reminder|answer|sdk)\b|\bwould\b[^.?!]*\bpay\b/i;

/**
 * Keeps one question about what happened, and drops "would you use…", which only collects politeness.
 * When nothing usable is left, asks where the thing they already tried broke.
 */
export function pastQuestion(q: string | undefined, tried?: string): string {
  const parts = sentences((q ?? "").trim());
  if (!parts.length) return "";
  const kept = parts.filter((s) => !HYPOTHETICAL.test(s));
  const asked = kept.findIndex((s) => s.includes("?"));
  if (asked >= 0) return kept.slice(0, asked + 1).join(" ");
  const said = tried && tried.length < 160 ? `You wrote “${tried.replace(/[.!?\s]+$/, "")}”.` : kept.join(" ");
  return `${said} Where did that break the last time?`.trim();
}

/** The money question must ask what the problem cost, not what they would pay. */
export const costQuestion = (q: string | undefined): string =>
  q && q.includes("?") && !HYPOTHETICAL.test(q) && !/\bpay|\bwould\b|\b(r|h)\d+\b|\$|€|£/i.test(q) ? q : "Roughly how many hours, or how much money, did this cost you last month?";

const IRREGULAR: Record<string, string> = { is: "are", was: "were", has: "have", does: "do", goes: "go", "isn't": "aren't", "wasn't": "weren't", "hasn't": "haven't", "doesn't": "don't" };
const plain = (verb: string) => IRREGULAR[verb] ?? (/(ss|us|is)$/.test(verb) ? verb : /[^aeiou]ies$/.test(verb) ? verb.slice(0, -3) + "y" : /(sh|ch|x|ss|zz)es$/.test(verb) ? verb.slice(0, -2) : /s$/.test(verb) ? verb.slice(0, -1) : verb);

/** Puts "they" where the model guessed he or she. For the model's own sentences only, never for a quote. */
export function neutral(s: string | undefined): string {
  const cased = (from: string, to: string) => (/^[A-Z]/.test(from) ? to[0].toUpperCase() + to.slice(1) : to);
  return (s ?? "")
    .replace(/\b(s?he)['’](s|d|ll)\b/gi, (_, who: string, end: string) => cased(who, end === "s" ? "they're" : `they'${end}`))
    .replace(/\b(s?he)((?: (?:already|still|also|just|now|never|always|often|really|only|then))*) ([a-z]+(?:n['’]t)?)\b/gi, (_, who: string, adverbs: string, verb: string) => `${cased(who, "they")}${adverbs} ${plain(verb.replace("’", "'"))}`)
    // "They were late and doesn't know": only helper verbs, since "and emails" may be a noun.
    .replace(/\b(they [^.;!?]*? (?:and|but) )(is|was|has|does|isn't|wasn't|hasn't|doesn't)\b/gi, (_, head: string, verb: string) => head + plain(verb))
    .replace(/\bs?he\b/gi, (w) => cased(w, "they"))
    .replace(/\b(himself|herself)\b/gi, (w) => cased(w, "themselves"))
    .replace(/\bhim\b/gi, (w) => cased(w, "them"))
    .replace(/\bhis\b/gi, (w) => cased(w, "their"))
    .replace(/\bher\b(?= [a-z])/gi, (w) => cased(w, "their"))
    .replace(/\bher\b/gi, (w) => cased(w, "them"));
}

/** How many telling words two short texts share. Shows when a headline describes a different person from the one it cites. */
export function overlap(a: string, b: string): number {
  const telling = (s: string) => new Set((s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((w) => !/^(who|whose|with|that|their|they|them|from|about|already|still|into|when|what|which|built|testing|using)$/.test(w)));
  const other = telling(b);
  return [...telling(a)].filter((w) => other.has(w)).length;
}

/** The part of a post worth showing when there is no usable quote. */
export function excerpt(post: Post, n = 220): string {
  const s = post.text && post.text !== post.title ? post.text : "";
  return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s;
}

/** Stable name for a thread across hunts. Short ids like r1 are reused, so nothing is stored under them. */
export function threadKey(post: Pick<Post, "url" | "source">): string {
  const id = post.source === "hn" ? post.url.match(/[?&]id=(\d+)/)?.[1] : post.url.match(/\/comments\/([a-z0-9]+)/i)?.[1];
  return id ? `${post.source}:${id.toLowerCase()}` : post.url.replace(/\/$/, "").toLowerCase();
}
