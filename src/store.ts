import { threadKey } from "./evidence";
import type { ThreadState } from "./openui/context";
import type { Post, ReceiptLine } from "./openui/types";

/** Everything here stays in the browser. The recorded hunt and live hunts use separate keys, so trying the sample never marks a real thread. */
const THREADS = (sample: boolean) => `hunch.v2.threads.${sample ? "sample" : "live"}`;
const HUNTS = "hunch.v2.hunts";
const KEEP = 6;

export interface SavedHunt {
  id: string;
  idea: string;
  program: string;
  posts: Post[];
  receipt: ReceiptLine[];
  money: string[];
  /** Tools the idea names, as the plan step read them and the idea's own words confirmed. */
  names?: string[];
  /** Renderer variables such as $view and $days. */
  state: Record<string, unknown>;
  /** Threads from the hunt before this one on the same idea. */
  seen: string[] | null;
}

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // Private mode or a full store. The page still works, it just won't remember.
  }
}

export const loadThreads = (sample: boolean) => read<Record<string, ThreadState>>(THREADS(sample), {});
export const saveThreads = (sample: boolean, threads: Record<string, ThreadState>) => write(THREADS(sample), threads);

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const loadHunts = () => read<SavedHunt[]>(HUNTS, []).filter((h) => h && h.id && h.program && Array.isArray(h.posts));

/** Saves the latest hunt per idea, newest first. Drops the oldest until it fits. */
export function saveHunt(h: SavedHunt): void {
  let all = [h, ...loadHunts().filter((x) => x.id !== h.id && !same(x.idea, h.idea))].slice(0, KEEP);
  while (all.length && !write(HUNTS, all)) all = all.slice(0, -1);
}

/** Threads from the last hunt on this idea, so the next one can say what is really new. */
export function seenBefore(idea: string): string[] | null {
  const before = loadHunts().find((h) => same(h.idea, idea));
  return before ? [...new Set([...(before.seen ?? []), ...before.posts.map(threadKey)])] : null;
}

/** Forgets every saved hunt and every draft, mark and correction in this browser. Nothing is kept anywhere else. */
export function clearHistory(): void {
  for (const k of [HUNTS, THREADS(false), THREADS(true)]) {
    try { localStorage.removeItem(k); } catch { /* nothing stored */ }
  }
}

/** An idea typed on the landing page travels to the app here, not in the address, so it never lands in history or logs. */
const ASK = "hunch.ask";
export const handOff = (idea: string) => { try { sessionStorage.setItem(ASK, idea); } catch { /* private mode: the app opens empty */ } };
export function takeHandOff(): string {
  try {
    const v = sessionStorage.getItem(ASK) ?? "";
    sessionStorage.removeItem(ASK);
    return v.trim();
  } catch {
    return "";
  }
}
