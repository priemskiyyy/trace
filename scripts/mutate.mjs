import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import { clearTimeout, setTimeout } from "node:timers";
import { mutants } from "./mutants.mjs";
import { workspace } from "./packages.mjs";

// `pnpm test:mutation sentry` runs only the mistakes that say so, or that are in a file with that name.
const [, , wanted = ""] = process.argv;

// Long enough for all tests of a package on a slow machine. Tests that hang on a mistake have noticed it.
const PATIENCE = 60_000;

for (const { file, find, describes } of mutants) {
  const places =
    readFileSync(path.join(workspace, file), "utf8").split(find).length - 1;

  if (places !== 1) {
    console.error(
      `"${describes}" fits ${places} places in ${file}. It has to fit one:\n${find}`,
    );
    process.exit(1);
  }
}

// Vitest writes its report into one file for all runs unless it is told otherwise.
const reports = mkdtempSync(path.join(tmpdir(), "trace-mutants-"));

const running = new Set();

// Each run is a process group of its own, so one that hangs would outlive this script.
process.on("exit", () => {
  for (const pid of running) {
    process.kill(-pid, "SIGKILL");
  }

  rmSync(reports, { recursive: true, force: true });
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(1));
}

const countFailures = (report) => {
  try {
    return JSON.parse(readFileSync(report, "utf8")).numFailedTests;
  } catch {
    return null;
  }
};

// A mistake runs the tests of the package it is in. `vue*` is Vue and its server render, and `datadog*` would be three adapters.
const getProject = (file) => {
  const [, group, adapter] = file.split("/");

  return group === "adapters" ? adapter : `${group}*`;
};

// The laws play every short story, which takes seconds. Most mistakes are noticed without them.
const WITHOUT_LAWS = ["--exclude", "**/laws/**"];
const LAWS = ["laws/orders", "laws/identity"];

const run = (project, number, chosen = []) =>
  new Promise((resolve) => {
    const report = path.join(
      reports,
      `${project.replace("*", "")}-${number}.json`,
    );

    const child = spawn(
      "node_modules/.bin/vitest",
      [
        "run",
        "--config",
        "scripts/mutate.config.mjs",
        "--project",
        project,
        "--reporter",
        "json",
        "--outputFile",
        report,
        // What a random story notices today, it can miss tomorrow. A mistake counts only when a fixed test sees it.
        "--exclude",
        "**/*.oracle.property.test.ts",
        // One red test has noticed it.
        "--bail",
        "1",
        ...chosen,
        "--maxWorkers",
        "1",
        // The devtools' queries take thirty times as long when all files share one page.
        ...(project === "devtools*" ? [] : ["--no-isolate"]),
      ],
      {
        cwd: workspace,
        env: { ...process.env, TRACE_MUTANT: number },
        stdio: "ignore",
        detached: true,
      },
    );

    running.add(child.pid);

    let hangs = false;

    const timer = setTimeout(() => {
      hangs = true;
      process.kill(-child.pid, "SIGKILL");
    }, PATIENCE);

    child.on("close", (code) => {
      clearTimeout(timer);
      running.delete(child.pid);
      resolve({ code, hangs, failures: countFailures(report) });
    });
  });

const waiting = [...mutants.entries()].filter(([, { file, describes }]) =>
  `${file}: ${describes}`.includes(wanted),
);

const count = waiting.length;

const projects = [...new Set(waiting.map(([, { file }]) => getProject(file)))];

// All at once they starve each other, and a test with a short limit turns red without any mistake.
const runAll = async (items, task) => {
  const queue = [...items.entries()];
  const answers = [];

  const drain = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [index, item] = next;

      answers[index] = await task(item);
    }
  };

  await Promise.all(Array.from({ length: availableParallelism() }, drain));

  return answers;
};

const baselines = await runAll(projects, (project) => run(project, undefined));

const red = projects.filter((_, index) => {
  const { code, failures } = baselines[index];

  return code !== 0 || failures !== 0;
});

if (red.length > 0) {
  console.error(
    `These tests are red before any mistake is planted: ${red.join(", ")}. A mutation run against them proves nothing. Without \`pnpm build\` the bindings are always red.`,
  );
  process.exit(1);
}

console.log(`Baseline green. Planting ${count} mistakes.\n`);

const survivors = [];

await runAll(waiting, async ([number, { file, describes }]) => {
  const project = getProject(file);
  const quick = await run(project, `${number}`, WITHOUT_LAWS);

  const { hangs, failures } =
    project === "core*" && !quick.hangs && quick.failures === 0
      ? await run(project, `${number}`, LAWS)
      : quick;

  if (hangs) {
    console.log(`caught   ${describes} (the tests hang)`);

    return;
  }

  // A run also fails when the mistake does not compile, and then no test has noticed it.
  if (failures > 0) {
    console.log(`caught   ${describes}`);

    return;
  }

  survivors.push(describes);
  console.log(`SURVIVED ${describes}`);
});

console.log(`\n${count - survivors.length} of ${count} mutants caught.`);

if (survivors.length > 0) {
  console.error(
    `\nSurvivors, each a missing test or dead code:\n  ${survivors.join("\n  ")}`,
  );
  process.exit(1);
}
