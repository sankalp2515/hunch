export const INTENTS = ["asking-for-tool", "would-pay", "has-workaround", "venting"] as const;
export type Intent = (typeof INTENTS)[number];

/** A real public post, normalised from Monid's provider output. The model only ever sees and cites its id. */
export interface Post {
  id: string;
  source: "reddit" | "hn";
  title: string;
  text: string;
  url: string;
  community: string;
  author?: string;
  date?: string;
  score?: number;
  comments?: number;
}

/** One line of the Monid receipt. Costs come from Monid's run record, never from the model. */
export interface ReceiptLine {
  step: "discover" | "inspect" | "run";
  provider?: string;
  endpoint: string;
  detail: string;
  cost?: number;
  ms?: number;
  ok: boolean;
}

export type HuntEvent =
  | { t: "status"; text: string }
  /** The answer is the saved sample, not a live hunt. */
  | { t: "sample"; note: string }
  | { t: "receipt"; line: ReceiptLine }
  | { t: "posts"; posts: Post[] }
  | { t: "build" }
  | { t: "fail"; text: string };

export interface HuntRequest {
  hunch: string;
  /** The program on screen, when this is a follow-up. */
  program?: string;
  /** The follow-up in the user's words. */
  followup?: string;
  /** Posts already on screen, sent back so a follow-up needs no new fetch. */
  posts?: Post[];
  /** Play the saved sample instead of searching. Costs nothing and needs no key. */
  sample?: boolean;
}
