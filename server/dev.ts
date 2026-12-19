import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../scripts/env.js";
import { handle } from "./hunt.js";
import { modelReady } from "./models.js";
import { monidReady } from "./monid.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
loadEnv(join(ROOT, ".env"));

/** With --site this one process serves the built page too. Without it, Vite serves the page and forwards /api here. */
const SITE = process.argv.includes("--site") ? join(ROOT, "dist") : null;
const PORT = Number(process.env.PORT ?? process.env.API_PORT ?? 8787);
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png" };

const server = createServer(async (req, res) => {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  const route = path === "/api/fresh" ? "fresh" : path === "/api/hunt" ? "hunt" : path === "/api/status" ? "status" : null;
  if (!route) {
    const file = SITE && join(SITE, normalize(path === "/" || path === "/hunt" || path === "/hunt/" ? "/index.html" : decodeURIComponent(path)));
    if (!file || !file.startsWith(SITE + sep) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end("Not found");
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    return void createReadStream(file).pipe(res);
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
});

server.on("error", (e: NodeJS.ErrnoException) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is already in use. Set PORT to another number and try again.` : e.message);
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", () => {
  const live = modelReady() && monidReady();
  if (SITE) console.log(`\n  Hunch is running at http://localhost:${PORT}\n  ${live ? "Live hunts are on." : "No keys found, so only the recorded hunt works. See .env.example to turn on live hunts."}\n  Press Ctrl+C to stop.\n`);
  else console.log(`Hunch API on http://127.0.0.1:${PORT}`);
});
