import { spawnSync } from "node:child_process";
import path from "node:path";
import { workspace } from "./packages.mjs";

// `TRACE_RUNS=5000 pnpm test:tear` plays more stories, and another TRACE_SEED other ones. Tear needs Bun.
const { TRACE_RUNS = "150", TRACE_SEED = "1" } = process.env;

// Tear finds the models by itself, and fails without one. They import `src/...`, which Bun resolves through the tsconfig of the package it runs in.
const { status } = spawnSync(
  path.join(workspace, "node_modules/.bin/tear"),
  ["test", "--runs", TRACE_RUNS, "--seed", TRACE_SEED],
  { cwd: path.join(workspace, "packages/core"), stdio: "inherit" },
);

if (status !== 0) {
  console.error(
    `Again: TRACE_SEED=${TRACE_SEED} TRACE_RUNS=${TRACE_RUNS} pnpm test:tear`,
  );
}

process.exit(status ?? 1);
