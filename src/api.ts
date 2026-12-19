import type { HuntEvent, HuntRequest, Post, ReceiptLine } from "./openui/types";

export const EVENT = "\u001e";

export interface StreamHandlers {
  onEvent: (e: HuntEvent) => void;
  /** The program text so far. */
  onProgram: (text: string) => void;
}

/** Posts a hunt and splits the stream into events (lines starting with EVENT) and OpenUI Lang. */
export async function streamHunt(req: HuntRequest, h: StreamHandlers, signal?: AbortSignal): Promise<string> {
  const res = await fetch("/api/hunt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req), signal });
  if (!res.ok || !res.body) throw new Error((await res.text().catch(() => "")) || `Request failed (${res.status})`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let program = "";
  let tail = "";
  const event = (line: string) => {
    try {
      const e = JSON.parse(line.slice(1)) as HuntEvent;
      if (e.t === "restart") program = "";
      h.onEvent(e);
    } catch {
      // A malformed event is skipped.
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    tail += decoder.decode(value, { stream: true });
    const lines = tail.split("\n");
    tail = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith(EVENT)) event(line);
      else program += line + "\n";
    }
    h.onProgram(tail.startsWith(EVENT) ? program : program + tail);
  }
  if (tail.startsWith(EVENT)) event(tail);
  else program += tail;
  h.onProgram(program);
  return program;
}

export async function latestPosts(topic: string, sample = false): Promise<{ rows: Post[]; receipt?: ReceiptLine[] }> {
  const res = await fetch("/api/fresh", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic, sample }) });
  // A failed search is reported to the renderer, which says so on the screen, instead of reading as a quiet week.
  if (!res.ok) throw new Error(res.status === 429 ? "the live search limit is reached for now" : ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `request failed (${res.status})`);
  return res.json();
}
