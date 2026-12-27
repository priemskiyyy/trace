import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { foldStory } from "src/laws/foldStory.fixture";
import { LAUNCHES } from "src/laws/launches.fixture";
import { World } from "src/laws/World.fixture";
import type { Action } from "src/laws/World.fixture";

/*
 * The same truth as in orders.test.ts, for stories too long to play all of them.
 *
 *   track, ada, track, out, start     // -> both waited, and the sign-out dropped both
 *   grant, track, deny, start         // -> `free` gets it, and `gated` never does
 *   track, track, track, start        // -> two fit, and the oldest is dropped
 *   ada, track (zoe is left)          // -> `free` forgets zoe first, where Trace is told to
 *
 * How the oracle knows: `foldStory` walks through the story once and keeps lists.
 *
 * Not here: calls from inside of callbacks (orders.test.ts), and answers that come late (races.tear.ts).
 */
const LAWS = {
  filed:
    "each destination files every event it may have, once, in order, under the person who was there, with their traits and in their group",
  receipts: "every receipt says what became of its event at each destination",
  launches:
    "whomever an earlier launch left with a provider, nobody who signs in inherits from a stranger Trace was told to reset, and a Trace that was not told to does what it always did",
};

const HISTORY_LENGTH = 40;

const STATES = [
  "free=submitted gated=submitted",
  "dropped: buffer-overflow",
  "dropped: identity-changed",
  "gated=dropped: consent",
];

const append =
  (...story: Action[]) =>
  (generated: Action[]) => [
    ...generated
      .filter((action) => action !== "start")
      .slice(0, HISTORY_LENGTH - story.length),
    ...story,
  ];

oracleProperty({
  id: "trace/delivery",
  law: {
    statement: `${LAWS.filed}. ${LAWS.receipts}. ${LAWS.launches}.`,
    authority:
      "docs/consent.md, docs/users.md, docs/flush.md, docs/receipts.md",
    limits: "Every provider answers at once.",
  },
  owns: [
    "src/utils/Trace.ts",
    "src/utils/internal/destinations/DestinationLane.ts",
    "src/utils/internal/destinations/LaneBuffer.ts",
    "src/utils/internal/consent/ConsentState.ts",
    "src/utils/internal/identity/IdentityState.ts",
    "src/utils/internal/identity/planIdentity.ts",
  ],
  histories: {
    arbitrary: fc.array(
      fc.oneof(
        {
          weight: 5,
          arbitrary: fc.constant<Action>("track"),
        },
        {
          weight: 11,
          arbitrary: fc.constantFrom<Action[]>(
            "ada",
            "bob",
            "out",
            "trait",
            "untrait",
            "join",
            "leave",
            "grant",
            "grant",
            "deny",
          ),
        },
        // Rare, so that something waits before it.
        { weight: 1, arbitrary: fc.constant<Action>("start") },
      ),
      { maxLength: HISTORY_LENGTH, size: "max" },
    ),
    runs: 500,
    fixedSeeds: [20_261_226],
    states: STATES,
    constructed: [
      {
        name: "two fit",
        enters: ["dropped: buffer-overflow", "free=submitted gated=submitted"],
        build: append("grant", "trait", "track", "track", "track", "start"),
      },
      {
        name: "ada leaves before the start",
        enters: ["dropped: identity-changed"],
        build: append("ada", "trait", "track", "bob", "track", "start"),
      },
      {
        name: "consent is taken back while it waits",
        enters: ["gated=dropped: consent"],
        build: append("grant", "track", "deny", "start", "grant", "track"),
      },
    ],
  },
  resolve: (steps) => steps,
  model: (steps) => ({
    ...foldStory(steps),
    launches: LAUNCHES.map(({ launch }) => foldStory(steps, launch).filed),
  }),
  reached: (_steps, _trace, { receipts }) => {
    const text = receipts.join("\n");

    return STATES.filter((state) => text.includes(state));
  },
  driver: (steps, observe) => {
    const [world, ...relaunched] = [
      new World({ inside: null }),
      ...LAUNCHES.map(({ launch }) => new World({ inside: null, launch })),
    ];

    const worlds = [world, ...relaunched];

    for (const each of worlds) {
      for (const step of steps) {
        each.step(step);
      }

      each.end();
    }

    observe(
      "problems",
      worlds.flatMap(({ problems }) => problems),
    );
    observe("filed", world.filed);
    observe("receipts", world.describeReceipts());
    observe(
      "launches",
      relaunched.map(({ filed }) => filed),
    );

    for (const each of worlds) {
      each.close();
    }
  },
  check: (_steps, trace, truth) => {
    const seen = new Map(
      [...trace].map(({ checkpoint, value }) => [checkpoint, value]),
    );

    return (
      differs("problems", LAWS.filed, seen.get("problems") ?? "nothing", []) ??
      differs(
        "filed",
        LAWS.filed,
        seen.get("filed") ?? "nothing",
        truth.filed,
      ) ??
      differs(
        "receipts",
        LAWS.receipts,
        seen.get("receipts") ?? "nothing",
        truth.receipts,
      ) ??
      differs(
        "launches",
        LAWS.launches,
        seen.get("launches") ?? "nothing",
        truth.launches,
      ) ??
      pass
    );
  },
  calibrations: [
    {
      name: "an event of ada is filed under bob",
      law: LAWS.filed,
      history: { constructed: "two fit" },
      corrupt: (trace) =>
        [...trace].map((observation) =>
          observation.checkpoint === "filed"
            ? {
                ...observation,
                value: { free: [{ number: 1, user: "bob" }], gated: [] },
              }
            : observation,
        ),
    },
    {
      name: "a dropped event is called submitted",
      law: LAWS.receipts,
      history: { constructed: "two fit" },
      corrupt: (trace) =>
        [...trace].map((observation) =>
          observation.checkpoint === "receipts"
            ? { ...observation, value: ["free=submitted"] }
            : observation,
        ),
    },
    {
      name: "an event goes out while the provider still holds the stranger",
      law: LAWS.launches,
      history: { constructed: "ada leaves before the start" },
      corrupt: (trace) =>
        [...trace].map((observation) =>
          observation.checkpoint === "launches"
            ? {
                ...observation,
                value: [{ free: [{ number: 1, user: "zoe" }], gated: [] }],
              }
            : observation,
        ),
    },
  ],
});
