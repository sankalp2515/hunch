import { createContext, useContext } from "react";
import type { Post } from "./types";

export interface HuntContext {
  /** Fetched posts by id. Components read quotes and links from here, so the model cannot invent them. */
  posts: Record<string, Post>;
  done: Set<string>;
  markDone: (id: string) => void;
}

export const HuntCtx = createContext<HuntContext>({ posts: {}, done: new Set(), markDone: () => {} });
export const useHunt = () => useContext(HuntCtx);
