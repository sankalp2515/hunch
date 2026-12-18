import type { HuntEvent, HuntRequest, Post } from "./openui/types";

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
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    tail += decoder.decode(value, { stream: true });
    const lines = tail.split("\n");
    tail = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith(EVENT)) {
        try {
          h.onEvent(JSON.parse(line.slice(1)) as HuntEvent);
        } catch {
          // A malformed event is skipped.
        }
      } else program += line + "\n";
    }
    h.onProgram(tail.startsWith(EVENT) ? program : program + tail);
  }
  if (tail && !tail.startsWith(EVENT)) program += tail;
  h.onProgram(program);
  return program;
}

export async function newPosts(args: Record<string, unknown>, sample = false): Promise<{ rows: Post[] }> {
  const res = await fetch("/api/fresh", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic: String(args.topic ?? ""), sample }) });
  if (!res.ok) return { rows: [] };
  return res.json();
}
