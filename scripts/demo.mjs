// One command from a clean checkout: installs what the lockfile says, builds the page, and serves it.
// Plain Node with no dependencies, because it runs before anything is installed.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 20 || (major === 20 && minor < 19)) {
  console.error(`Hunch needs Node 20.19 or newer. This is ${process.versions.node}.`);
  process.exit(1);
}

const run = (command, args) => {
  const r = spawnSync(command, args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

if (!existsSync(join(root, "node_modules", "vite"))) {
  console.log("Installing dependencies (first run only)");
  run("npm", ["ci", "--no-audit", "--no-fund"]);
}
console.log("Building the page");
run("npx", ["--no-install", "vite", "build", "--logLevel", "warn"]);

const server = spawnSync(process.execPath, ["--import", "tsx", join("server", "dev.ts"), "--site"], { cwd: root, stdio: "inherit" });
process.exit(server.status ?? 0);
