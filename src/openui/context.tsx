import { createContext, useContext } from "react";
import type { RuledOut } from "../evidence";
import type { Post } from "./types";

/** What the founder did with one thread. Opening and copying are facts about clicks; only they can say they replied. */
export interface ThreadState {
  draft?: string;
  copied?: boolean;
  opened?: boolean;
  replied?: boolean;
  /** The founder's own reason this thread is not a fit. */
  ruledOut?: RuledOut;
  /** The founder's question from before they took one Hunch offered, so they can put it back. */
  kept?: string;
}

/** The thread in front of the founder, kept while the question changes. */
export interface Selection { key: string }

export interface HuntContext {
  /** Fetched posts by id. Components read quotes and links from here, so the model cannot invent them. */
  posts: Record<string, Post>;
  /** Ages are counted from here: now for a live hunt, the recording date for the sample. */
  asOf: number;
  /** In the recorded hunt, the only changes it can answer. Null when anything can be asked. */
  asks: string[] | null;
  /** Threads from this founder's last visit to the same idea. Null on a first visit. */
  seen: Set<string> | null;
  /** Saved state by stable thread key, never by short id. */
  threads: Record<string, ThreadState>;
  update: (key: string, change: ThreadState) => void;
  selection: Selection | null;
  select: (s: Selection) => void;
  /** The condition the founder switched off for now, by its label. */
  lifted: string | null;
  setLifted: (label: string | null) => void;
  /** Views already on the screen, so switching back needs no new answer. */
  views: Set<string>;
  busy: boolean;
  /** Tools the idea names that no fixed list knows, such as "linear" in "notes into linear issues". Each one is a word of the idea. */
  names?: string[];
  /** Starts a new hunt. */
  search: (idea: string) => void;
  editSearch: () => void;
}

const nothing = () => {};
export const HuntCtx = createContext<HuntContext>({
  posts: {}, asOf: Date.now(), asks: null, seen: null, threads: {}, update: nothing, selection: null, select: nothing,
  lifted: null, setLifted: nothing, views: new Set(), busy: false, search: nothing, editSearch: nothing,
});
export const useHunt = () => useContext(HuntCtx);

/** Switches the screen to another view. */
export const GoCtx = createContext<(view: string) => void>(nothing);
