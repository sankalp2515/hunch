import { Renderer } from "@openuidev/react-lang";
import { useEffect, useMemo, useState } from "react";
import { HuntCtx, type HuntContext, type Selection, type ThreadState } from "../openui/context";
import { library } from "../openui/library";
import { handOff } from "../store";
import { asks, fresh, posts, program, recordedAt } from "./data";

/** Opens the app on the recorded hunt, carrying what was clicked so it opens there, once. */
const toApp = (ask?: string) => location.assign(ask ? `/hunt?then=${encodeURIComponent(ask)}#sample` : "/hunt#sample");

/**
 * The real product, not a picture of it: the recorded hunt's OpenUI Lang program, streamed line by line
 * into the same renderer and components the app uses.
 */
export function Sheet() {
  const [shown, setShown] = useState("");
  const [threads, setThreads] = useState<Record<string, ThreadState>>({});
  const [selection, setSelection] = useState<Selection | null>(null);
  const [lifted, setLifted] = useState<string | null>(null);
  const done = shown.length >= program.length;

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(program);
    // About as fast as the Gateway writes, compressed: whole statements, a line every 70 ms.
    const lines = program.split("\n");
    let i = 0;
    const tick = () => {
      i += 1;
      setShown(lines.slice(0, i).join("\n"));
      if (i < lines.length) timer = window.setTimeout(tick, 70);
    };
    let timer = window.setTimeout(tick, 500);
    return () => window.clearTimeout(timer);
  }, []);

  const ctx: HuntContext = useMemo(() => ({
    posts: Object.fromEntries(posts.map((p) => [p.id, p])),
    asOf: Date.parse(recordedAt),
    asks,
    seen: null,
    threads,
    update: (key, change) => setThreads((prev) => ({ ...prev, [key]: { ...prev[key], ...change } })),
    selection,
    select: setSelection,
    lifted,
    setLifted,
    views: new Set(["talk"]),
    busy: !done,
    search: (text) => { handOff(text); location.assign("/hunt"); },
    editSearch: () => document.getElementById("hero-idea")?.focus(),
  }), [threads, selection, lifted, done]);

  const tools = useMemo(() => ({ latest_posts: async () => ({ rows: fresh }) }), []);

  return (
    <HuntCtx.Provider value={ctx}>
      <div className={`sheet-body${done ? "" : " streaming"}`}>
        {shown && (
          <Renderer
            library={library}
            response={shown}
            isStreaming={!done}
            toolProvider={tools}
            onAction={(event) => {
              if (event.type === "continue_conversation") toApp(event.humanFriendlyMessage);
            }}
          />
        )}
      </div>
    </HuntCtx.Provider>
  );
}
