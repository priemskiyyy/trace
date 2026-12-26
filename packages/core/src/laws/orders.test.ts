import { foldStory } from "src/laws/foldStory.fixture";
import { World } from "src/laws/World.fixture";
import type { Action, Moment, Story } from "src/laws/World.fixture";
import { expect, test } from "vitest";

/*
 * Every short story, shortest first and without luck: who may get an event, whose it is, and what an
 * application does from inside of a callback. TRACE_DEPTH=1 makes each story one step longer, which
 * is the night: every order of six steps.
 */
const DEPTH = Number.parseInt(process.env.TRACE_DEPTH ?? "0", 10);

const PATIENCE = { timeout: 600_000 };

const ACTIONS: Action[] = [
  "start",
  "track",
  "ada",
  "bob",
  "out",
  "trait",
  "untrait",
  "grant",
  "deny",
];

const MOMENTS: Moment[] = [
  "events listener",
  "event accepted",
  "event landed",
  "consent changed",
  "destination ready",
  "provider identity",
  "provider track",
  "provider collection",
];

function* listSteps(length: number): Generator<Action[], void, undefined> {
  if (length === 0) {
    yield [];

    return;
  }

  for (const before of listSteps(length - 1)) {
    for (const action of ACTIONS) {
      yield [...before, action];
    }
  }
}

const play = ({ steps, inside }: Story) => {
  const world = new World({ inside });

  for (const step of steps) {
    world.step(step);
  }

  world.end();

  return world;
};

const blame = (story: Story, problem: string) =>
  expect.fail(`${problem}\n${JSON.stringify(story)}`);

test(
  "every order of start, events, people and consent ends as the docs say",
  PATIENCE,
  () => {
    let count = 0;

    for (let length = 1; length <= 5 + DEPTH; length += 1) {
      for (const steps of listSteps(length)) {
        const story: Story = { steps, inside: null };
        const world = play(story);
        const truth = foldStory(steps);

        count += 1;

        const [problem] = world.problems;

        if (problem !== undefined) {
          blame(story, problem);
        }

        if (JSON.stringify(world.filed) !== JSON.stringify(truth.filed)) {
          expect(world.filed, JSON.stringify(steps)).toEqual(truth.filed);
        }

        if (world.describeReceipts().join() !== truth.receipts.join()) {
          expect(world.describeReceipts(), JSON.stringify(steps)).toEqual(
            truth.receipts,
          );
        }
      }
    }

    // A story that gets lost is lost in silence.
    expect(count).toBe((9 ** (6 + DEPTH) - 9) / 8);
  },
);

test(
  "whatever an application does at every callback, each law holds",
  PATIENCE,
  () => {
    let count = 0;

    // One from the beginning, and one where a person is known and everything is open.
    for (const start of [[], ["start", "grant", "ada"]] satisfies Action[][]) {
      for (const steps of listSteps(3 + DEPTH)) {
        for (const moment of MOMENTS) {
          for (const action of ACTIONS) {
            const story: Story = {
              steps: [...start, ...steps],
              inside: { moment, action },
            };

            count += 1;

            const [problem] = play(story).problems;

            if (problem !== undefined) {
              blame(story, problem);
            }
          }
        }
      }
    }

    expect(count).toBe(2 * 9 ** (3 + DEPTH) * MOMENTS.length * ACTIONS.length);
  },
);
