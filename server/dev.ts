import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { handle } from "./hunt";

// Load .env without a dependency.
if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const PORT = Number(process.env.API_PORT ?? 8787);

createServer(async (req, res) => {
  const route = req.url?.startsWith("/api/fresh") ? "fresh" : req.url?.startsWith("/api/hunt") ? "hunt" : null;
  if (!route) {
    res.writeHead(404).end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  const request = new Request(`http://localhost${req.url}`, {
    method: req.method,
    headers: { "content-type": req.headers["content-type"] ?? "", "x-real-ip": req.socket.remoteAddress ?? "local" },
    body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
    signal: abort.signal,
  });
  const response = await handle(request, route);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (!response.body) return void res.end();
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);
    }
  } catch {
    // Client went away.
  }
  res.end();
}).listen(PORT, "127.0.0.1", () => console.log(`Hunch API on http://127.0.0.1:${PORT}${process.env.HUNCH_FIXTURE === "1" ? " (replay mode)" : ""}`));
