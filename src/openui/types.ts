/** Where a thread belongs. The model proposes one; `judge` in evidence.ts has the last word. */
export const LANES = ["ask", "research", "challenge"] as const;
export type Lane = (typeof LANES)[number];

/** The second question every screen can answer. Fixed here, so it is offered even when the model forgets its tab. */
export const MONEY_ASK = "Could I charge for this?";

/** One reply in a thread. `by` says whether the person who posted the thread wrote it. */
export interface Reply {
  by: "author" | "other";
  text: string;
  date?: string;
}

/** A real public post, normalised from Monid's provider output. The model only ever sees and cites its id. */
export interface Post {
  id: string;
  source: "reddit" | "hn";
  title: string;
  text: string;
  url: string;
  community: string;
  date?: string;
  score?: number;
  comments?: number;
  /** The thread no longer takes replies. */
  closed?: boolean;
  /** Set once the thread was opened, even when it has no replies. Unset means nobody checked. */
  replies?: Reply[];
  /** The id of an earlier post with the same text: one announcement posted twice, not two pieces of evidence. */
  sameAs?: string;
  /** The Monid tool that returned this post, as "provider /endpoint". Unset in recordings made before it was kept. */
  via?: string;
  /** The Monid tool that read the replies. */
  repliesVia?: string;
}

/** One line of the Monid receipt. Costs come from Monid's run record, never from the model. */
export interface ReceiptLine {
  step: "discover" | "inspect" | "run" | "model";
  provider?: string;
  endpoint: string;
  detail: string;
  /** For "model" lines: who answered, the OpenUI Gateway or the Nebius backup. Otherwise the Monid provider. */
  /** USD. Unset means Monid reported no cost, which is not the same as free. */
  cost?: number;
  ms?: number;
  ok: boolean;
}

export type HuntEvent =
  | { t: "status"; text: string }
  /** The answer replays a recorded hunt. `asks` are the only changes the recording can answer. */
  | { t: "sample"; idea: string; note: string; at: string; asks: string[] }
  | { t: "receipt"; line: ReceiptLine }
  | { t: "posts"; posts: Post[] }
  /** Searches to run if the founder asks about money. The page sends them back with that question. */
  | { t: "plan"; money: string[]; names?: string[] }
  | { t: "build" }
  /** Throw away the program so far. A new one follows. */
  | { t: "restart" }
  /** Part of the research couldn't run. The answer stands on the rest, and says so. */
  | { t: "partial"; text: string }
  | { t: "fail"; text: string };

export interface HuntRequest {
  hunch: string;
  /** The program on screen, when this is a follow-up. */
  program?: string;
  /** The follow-up in the user's words. */
  followup?: string;
  /** Posts already on screen, sent back so a follow-up can cite them. */
  posts?: Post[];
  /** Money searches planned with the first answer. */
  money?: string[];
  /** Replay the recorded hunt instead of searching. Costs nothing and needs no key. */
  sample?: boolean;
  /** Set on the server when part of the research failed. Never read from the client. */
  searchNote?: string;
}
