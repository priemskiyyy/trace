import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Compiles every `ts` and `tsx` fence in the documentation and the skills
// against the built packages, so an example cannot drift from the API it
// shows. `intent maintainer validate` cannot do this for the skills: it
// compiles each package's `src` without the `src/*` paths, so every export it
// sees is `any`.
//
// - The fence properties are Intent's: `no-check` skips a fence, and
//   `expect-error` or `expect-error=TS2339` requires it to fail with those
//   codes. A fence Intent misjudges because of that `any` keeps `no-check` and
//   is marked `<!-- snippet: check -->` on the line before, which checks it
//   here. A documentation fence that is not a whole statement is marked
//   `<!-- snippet: fragment -->` and skipped.
// - The documentation compiles as one program, with the names it uses without
//   declaring them in `snippets.ambient.d.ts` and `snippets.modules.d.ts`.
// - Each skill page compiles as a program of its own, because a skill is one
//   application: a fence whose first line is `// src/trace.ts` is that module
//   for the page's other fences, the first time the page names it. The modules
//   a page imports without writing them are declared in `scripts/snippets/src/`,
//   or in `scripts/snippets/<skill>/src/` where one skill needs its own.

const workspace = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(workspace, ".artifacts", "snippets");
const BINDINGS = ["react", "vue", "solid", "svelte"];

// Every published entry, read from each package's own `exports`, so a new
// package is checked without being listed here.
const entryName = (packageName, subpath) => {
  if (subpath === ".") {
    return packageName;
  }

  return `${packageName}/${subpath.slice("./".length)}`;
};

const entries = Object.fromEntries(
  ["packages", "packages/adapters"].flatMap((group) =>
    readdirSync(path.join(workspace, group))
      .filter((directory) =>
        existsSync(path.join(workspace, group, directory, "package.json")),
      )
      .flatMap((directory) => {
        const manifest = JSON.parse(
          readFileSync(
            path.join(workspace, group, directory, "package.json"),
            "utf8",
          ),
        );

        return Object.entries(manifest.exports ?? {}).flatMap(
          ([subpath, target]) => {
            if (typeof target?.types !== "string") {
              return [];
            }

            return [
              [
                entryName(manifest.name, subpath),
                [path.join(workspace, group, directory, target.types)],
              ],
            ];
          },
        );
      }),
  ),
);

// The TanStack Devtools shells are dev dependencies of the devtools package, so
// the plugin's examples compile against the versions its tests run.
for (const name of ["@tanstack/devtools", "@tanstack/react-devtools"]) {
  const directory = path.join(
    workspace,
    "packages/devtools/node_modules",
    name,
  );

  const manifest = JSON.parse(
    readFileSync(path.join(directory, "package.json"), "utf8"),
  );

  entries[name] = [path.join(directory, manifest.types)];
}

const listMarkdown = (directory) =>
  readdirSync(path.join(workspace, directory), { withFileTypes: true }).flatMap(
    (entry) => {
      const relative = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        const skipped = ["node_modules", "dist", ".vitepress", ".artifacts"];

        return skipped.includes(entry.name) ? [] : listMarkdown(relative);
      }

      return entry.name.endsWith(".md") ? [relative] : [];
    },
  );

const getSkill = (file) => file.match(/\/skills\/([^/]+)\//)?.[1] ?? null;

const files = [
  "README.md",
  ...listMarkdown("docs"),
  ...listMarkdown("packages").filter(
    (file) => file.endsWith("README.md") || getSkill(file) !== null,
  ),
  ...(existsSync(path.join(workspace, "examples"))
    ? listMarkdown("examples")
    : []),
];

const snippets = [];
let skipped = 0;

for (const file of files) {
  const lines = readFileSync(path.join(workspace, file), "utf8").split("\n");
  let open = null;

  for (const [index, line] of lines.entries()) {
    if (open === null) {
      const fence = line.match(/^```(tsx?)(?:\s+(.*))?$/);

      if (fence === null) {
        continue;
      }

      const properties = (fence[2] ?? "").split(/\s+/);

      const marker = lines
        .slice(0, index)
        .findLast((text) => text.trim() !== "")
        ?.trim();

      const expectError = properties
        .map((property) =>
          property.match(/^expect-error(?:="?(TS\d+(?:,TS\d+)*)"?)?$/),
        )
        .find((match) => match !== null);

      open = {
        file,
        line: index + 1,
        extension: fence[1],
        skipped:
          marker === "<!-- snippet: fragment -->" ||
          (properties.includes("no-check") &&
            marker !== "<!-- snippet: check -->"),
        expectedErrors:
          expectError === undefined ? null : (expectError[1]?.split(",") ?? []),
        body: [],
      };
      continue;
    }

    if (line.startsWith("```")) {
      if (open.skipped) {
        skipped += 1;
      } else {
        snippets.push(open);
      }

      open = null;
      continue;
    }

    open.body.push(line);
  }
}

const readScript = (name) =>
  readFileSync(path.join(workspace, "scripts", name), "utf8");

// ESLint allows the interface that declaration merging needs only in a
// binding's own Register.ts, so these registrations are generated. An
// augmentation finds only a module the program imports, hence the imports.
const register = (bindings, trace) =>
  [
    ...bindings.map(
      (binding) => `import type {} from "@priemskiyyy/trace-${binding}";\n`,
    ),
    ...bindings.map(
      (binding) => `
declare module "@priemskiyyy/trace-${binding}" {
  interface Register {
    trace: ${trace};
  }
}
`,
    ),
  ].join("");

const programs = [
  {
    directory: path.join(output, "docs"),
    members: snippets.filter((snippet) => getSkill(snippet.file) === null),
    declarations: {
      "ambient.d.ts": `${readScript("snippets.ambient.d.ts")}${register(["react"], "typeof trace")}`,
      "modules.d.ts": readScript("snippets.modules.d.ts"),
    },
    skill: null,
  },
  ...Object.entries(
    Object.groupBy(
      snippets.filter((snippet) => getSkill(snippet.file) !== null),
      (snippet) => snippet.file,
    ),
  ).map(([file, members]) => ({
    directory: path.join(output, file.replace(/[^a-zA-Z0-9]+/g, "_")),
    members,
    declarations: {
      "modules.d.ts": readScript("snippets.modules.d.ts"),
      ...(members.some((snippet) =>
        snippet.body.some((line) => line.trim() === "interface Register {"),
      )
        ? {}
        : {
            "register.ts": register(
              BINDINGS,
              'typeof import("src/trace").trace',
            ),
          }),
    },
    skill: getSkill(file),
  })),
];

const baseOptions = ts.convertCompilerOptionsFromJson(
  {
    target: "ES2022",
    lib: ["ES2022", "DOM", "DOM.Iterable"],
    module: "ESNext",
    moduleResolution: "Bundler",
    jsx: "react-jsx",
    strict: true,
    noUncheckedIndexedAccess: true,
    exactOptionalPropertyTypes: true,
    skipLibCheck: true,
    noEmit: true,
  },
  workspace,
).options;

// Google Analytics and Umami snippets in the documentation read the globals
// these declare. A skill names the types it needs with a reference.
const docsTypes = ["node", "vite/client", "gtag.js", "umami-browser"];

const cache = new Map();
const failures = [];
let checked = 0;

rmSync(output, { recursive: true, force: true });

for (const program of programs) {
  mkdirSync(program.directory, { recursive: true });

  // The page's own modules are written last, over the skill's and the shared ones.
  const fixtures = program.skill === null ? [] : ["", program.skill];

  for (const fixture of fixtures) {
    const source = path.join(workspace, "scripts/snippets", fixture, "src");

    if (existsSync(source)) {
      cpSync(source, path.join(program.directory, "src"), { recursive: true });
    }
  }

  const written = new Set();

  for (const snippet of program.members) {
    const named = snippet.body[0]?.match(/^\/\/ (src\/[\w/.-]+\.tsx?)$/)?.[1];

    const isModule =
      program.skill !== null && named !== undefined && !written.has(named);

    const slug = snippet.file.replace(/[^a-zA-Z0-9]+/g, "_");

    snippet.path = path.join(
      program.directory,
      isModule ? named : `${slug}__L${snippet.line}.${snippet.extension}`,
    );

    if (isModule) {
      written.add(named);
    }

    mkdirSync(path.dirname(snippet.path), { recursive: true });
    writeFileSync(
      snippet.path,
      `// ${snippet.file}:${snippet.line}\n${snippet.body.join("\n")}\nexport {};\n`,
    );
  }

  const declarations = Object.entries(program.declarations).map(
    ([name, text]) => {
      writeFileSync(path.join(program.directory, name), text);

      return path.join(program.directory, name);
    },
  );

  const options = {
    ...baseOptions,
    types: program.skill === null ? docsTypes : [],
    paths: {
      ...entries,
      ...(program.skill === null
        ? {}
        : { "src/*": [path.join(program.directory, "src/*")] }),
    },
  };

  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);

  // The packages' declarations parse once for every program.
  host.getSourceFile = (fileName, ...rest) => {
    if (fileName.startsWith(output)) {
      return getSourceFile(fileName, ...rest);
    }

    if (!cache.has(fileName)) {
      cache.set(fileName, getSourceFile(fileName, ...rest));
    }

    return cache.get(fileName);
  };

  const diagnostics = ts.getPreEmitDiagnostics(
    ts.createProgram({
      rootNames: [
        ...program.members.map((snippet) => snippet.path),
        ...declarations,
      ],
      options,
      host,
    }),
  );

  for (const diagnostic of diagnostics) {
    const message = `TS${diagnostic.code} ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`;

    const snippet = program.members.find(
      (candidate) => candidate.path === diagnostic.file?.fileName,
    );

    if (snippet === undefined) {
      const where = diagnostic.file?.fileName ?? "tsc";

      failures.push(`${path.relative(workspace, where)}: ${message}`);
      continue;
    }

    if (snippet.expectedErrors !== null) {
      continue;
    }

    const { line } = diagnostic.file.getLineAndCharacterOfPosition(
      diagnostic.start ?? 0,
    );

    // Line 0 of the generated file is the `// file:line` header.
    failures.push(`${snippet.file}:${snippet.line + line}: ${message}`);
  }

  for (const snippet of program.members) {
    checked += 1;

    if (snippet.expectedErrors === null) {
      continue;
    }

    const reported = new Set(
      diagnostics
        .filter((diagnostic) => diagnostic.file?.fileName === snippet.path)
        .map((diagnostic) => `TS${diagnostic.code}`),
    );

    const isExpected =
      reported.size > 0 &&
      snippet.expectedErrors.every((code) => reported.has(code));

    if (!isExpected) {
      failures.push(
        `${snippet.file}:${snippet.line}: expected ${snippet.expectedErrors.join(", ") || "an error"}, but got ${[...reported].join(", ") || "none"}`,
      );
    }
  }
}

if (failures.length > 0) {
  process.stderr.write(`${failures.join("\n")}\n`);
  process.stderr.write(
    `\nSome of the ${checked} snippets do not compile as marked.\n`,
  );
  process.exit(1);
}

process.stdout.write(
  `${checked} snippets compile as marked across ${files.length} files. ${skipped} skipped.\n`,
);
