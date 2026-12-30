// The adapters whose servers anybody can run, against those servers. It needs Docker, which is why it stays out of `pnpm check`.
import { spawnSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const COMPOSE = ["compose", "-f", "tests/servers/compose.yaml"];

const READY = [
  "http://127.0.0.1:4500/api/heartbeat",
  "http://127.0.0.1:4510/api/health",
];

const run = (command, args) =>
  spawnSync(command, args, { cwd: root, stdio: "inherit" }).status ?? 1;

const isReady = async (url) => {
  try {
    const response = await fetch(url);

    return response.ok;
  } catch {
    return false;
  }
};

const waitFor = async (url, attempts = 240) => {
  if (await isReady(url)) {
    return;
  }

  if (attempts === 0) {
    throw new Error(`${url} did not become ready.`);
  }

  await setTimeout(500);

  return waitFor(url, attempts - 1);
};

// Ctrl+C reaches the child too; this process stays to remove the containers.
process.on("SIGINT", () => {});

let status = 1;

try {
  if (run("docker", [...COMPOSE, "up", "-d"]) === 0) {
    await Promise.all(READY.map((url) => waitFor(url)));
    status = run("pnpm", [
      "exec",
      "playwright",
      "test",
      "-c",
      "tests/servers/playwright.config.ts",
      ...process.argv.slice(2),
    ]);
  }
} finally {
  run("docker", [...COMPOSE, "down", "-v"]);
}

process.exit(status);
