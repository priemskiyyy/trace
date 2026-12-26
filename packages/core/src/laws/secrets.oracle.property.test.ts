import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { createMockAdapter } from "src/mock/createMockAdapter";
import type { TraceDiagnosticEvent } from "src/types/TraceDiagnosticEvent";
import type { TrackedEvent } from "src/types/TrackedEvent";
import { event } from "src/utils/event";
import { Trace } from "src/utils/Trace";

/*
 * A value under a name that is redacted leaves Trace nowhere, whatever it is and wherever it stands.
 *
 *   track(name, { headers: { Authorization: SECRET } })   // -> no headers.Authorization
 *   context({ cardToken: { number: SECRET } })            // -> no cardToken at all
 *   traits({ password: SECRET })                          // -> no trait, and no identity step for it
 *
 * How the oracle knows: every value below a name from the list in docs/privacy.md carries one word,
 * and every other value another one. Then it is a plain search for the word in the text of all that
 * left. The names are written here again, and not taken from the library.
 *
 * Not here: a secret inside of a text, which the docs leave to the application.
 */
const LAWS = {
  secret:
    "no value under a redacted name is in what a destination, a listener or a diagnostic gets",
  open: "what stands under no redacted name still arrives",
};

const SECRET = "hunter2";
const OPEN = "harmless";

// From docs/privacy.md, "Without configuration, `isSensitiveKey` decides".
const SENSITIVE: string[] = [
  "token",
  "cardToken",
  "Authorization",
  "PASSWORD",
  "oldPasswd",
  "client_secret",
  "Set-Cookie",
  "credentials",
  "bearer",
  "jwtValue",
  "session_id",
  "sessionId",
  "x-api-key",
  "accessKey",
  "PRIVATE_KEY",
];

const PLAIN = ["url", "plan", "size", "id", "0", "17", "a.b"];

type Shape = "text" | "object" | "array" | "nested";

type Place =
  | "properties"
  | "call context"
  | "scope context"
  | "trace context"
  | "default context"
  | "traits"
  | "user traits"
  | "group traits";

type Entry = { place: Place; path: string[]; shape: Shape };

const PLACES: Place[] = [
  "properties",
  "call context",
  "scope context",
  "trace context",
  "default context",
  "traits",
  "user traits",
  "group traits",
];

const isSecret = ({ path }: Entry) =>
  path.some((name) => SENSITIVE.includes(name));

const createValue = (shape: Shape, word: string): unknown => {
  const values: Record<Shape, unknown> = {
    text: word,
    object: { value: word },
    array: [1, [word]],
    nested: { list: [{ value: word }] },
  };

  return values[shape];
};

/** The entries of one place as one object. A name of its own for each keeps them apart, unless the first name is the secret. */
const createData = (entries: Entry[], place: Place) =>
  Object.fromEntries(
    entries.flatMap((entry, at): [string, unknown][] => {
      if (entry.place !== place) {
        return [];
      }

      const word = `${isSecret(entry) ? SECRET : OPEN}-${at}-`;
      const [first = "none", ...rest] = entry.path;
      let value = createValue(entry.shape, word);

      for (const name of [...rest].reverse()) {
        value = Object.fromEntries([[name, value]]);
      }

      return [[`${first}${"_".repeat(at + 1)}`, value]];
    }),
  );

const play = (entries: Entry[]) => {
  const heard: TrackedEvent[] = [];
  const diagnostics: TraceDiagnosticEvent[] = [];
  const mock = createMockAdapter();

  const trace = new Trace({
    events: { Tapped: event<Record<string, unknown>>() },
    destinations: { mock: mock.adapter },
    defaults: { context: createData(entries, "default context") },
  });

  trace.events.subscribe((tracked) => heard.push(tracked));
  trace.diagnostics.events.subscribe((tracked) => diagnostics.push(tracked));
  trace.start();
  trace.user({ id: "ada", traits: createData(entries, "user traits") });
  trace.traits(createData(entries, "traits"));
  trace.group("workspace", {
    id: "w_1",
    traits: createData(entries, "group traits"),
  });
  trace.context(createData(entries, "trace context"));

  const receipt = trace
    .scope({ context: createData(entries, "scope context") })
    .track("Tapped", createData(entries, "properties"), {
      context: createData(entries, "call context"),
    });

  return {
    events: mock.tracks.map(({ event: tracked }) => tracked),
    all: [
      mock.sessions,
      heard,
      diagnostics,
      trace.diagnostics.get(),
      receipt.status.get(),
    ],
  };
};

/** Each number stands for the entry whose word was found. */
const findWords = (value: unknown, word: string) => {
  const text = JSON.stringify(value);

  return [...text.matchAll(new RegExp(`${word}-(\\d+)-`, "g"))]
    .map(([, at]) => Number(at))
    .filter((at, index, all) => all.indexOf(at) === index)
    .sort((one, other) => one - other);
};

const MAX_ENTRIES = 14;

const append =
  (...entries: Entry[]) =>
  (generated: Entry[]) => [
    ...generated.slice(0, MAX_ENTRIES - entries.length),
    ...entries,
  ];

oracleProperty({
  id: "trace/secrets",
  law: {
    statement: `${LAWS.secret}, and ${LAWS.open}.`,
    authority: "docs/privacy.md, Redacting by key",
    limits:
      "The names are those of the docs in a few spellings, and a name that no rule knows is the application's own matter.",
  },
  owns: [
    "src/utils/internal/privacy/sanitizeValue.ts",
    "src/utils/internal/intake/prepareEvent.ts",
    "src/utils/internal/intake/prepareLayer.ts",
    "src/utils/internal/intake/boundLayer.ts",
    "src/utils/internal/intake/composeContext.ts",
    "src/utils/isSensitiveKey.ts",
  ],
  histories: {
    arbitrary: fc.array(
      fc.record({
        place: fc.constantFrom(...PLACES),
        path: fc.array(
          fc.oneof(fc.constantFrom(...SENSITIVE), fc.constantFrom(...PLAIN)),
          { minLength: 1, maxLength: 3 },
        ),
        shape: fc.constantFrom<Shape[]>("text", "object", "array", "nested"),
      }),
      { maxLength: MAX_ENTRIES, size: "max" },
    ),
    runs: 300,
    fixedSeeds: [20_261_226],
    states: ["a secret", "a secret below another name", "harmless"],
    constructed: [
      {
        name: "a header",
        enters: ["a secret below another name", "harmless"],
        build: append(
          { place: "properties", path: ["url"], shape: "text" },
          {
            place: "call context",
            path: ["size", "Authorization"],
            shape: "text",
          },
        ),
      },
      {
        name: "a whole trait",
        enters: ["a secret"],
        build: append({
          place: "traits",
          path: ["cardToken"],
          shape: "nested",
        }),
      },
    ],
  },
  resolve: (entries) => entries,
  model: (entries) => ({
    secrets: [],
    open: entries.flatMap((entry, at) => (isSecret(entry) ? [] : [at])),
  }),
  reached: (entries) =>
    entries.flatMap((entry) => {
      if (!isSecret(entry)) {
        return ["harmless"];
      }

      return SENSITIVE.includes(entry.path[0] ?? "")
        ? ["a secret"]
        : ["a secret below another name"];
    }),
  driver: (entries, observe) => {
    const left = play(entries);

    observe("secrets", findWords(left, SECRET));
    observe("open", findWords(left.events, OPEN));
  },
  check: (_entries, trace, expected) => {
    const seen = new Map(
      [...trace].map(({ checkpoint, value }) => [checkpoint, value]),
    );

    return (
      differs(
        "secrets",
        LAWS.secret,
        seen.get("secrets") ?? "nothing",
        expected.secrets,
      ) ??
      differs(
        "open",
        LAWS.open,
        seen.get("open") ?? "nothing",
        expected.open,
      ) ??
      pass
    );
  },
  calibrations: [
    {
      name: "one secret leaves",
      law: LAWS.secret,
      history: { constructed: "a whole trait" },
      corrupt: (trace) =>
        [...trace].map((observation) =>
          observation.checkpoint === "secrets"
            ? { ...observation, value: [0] }
            : observation,
        ),
    },
    {
      name: "everything is redacted",
      law: LAWS.open,
      history: { constructed: "a header" },
      corrupt: (trace) =>
        [...trace].map((observation) =>
          observation.checkpoint === "open"
            ? { ...observation, value: [] }
            : observation,
        ),
    },
  ],
});
