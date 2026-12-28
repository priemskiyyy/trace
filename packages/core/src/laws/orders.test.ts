import { foldStory } from "src/laws/foldStory.fixture";
import { LAUNCHES } from "src/laws/launches.fixture";
import { World } from "src/laws/World.fixture";
import type { Action, Launch, Moment, Story } from "src/laws/World.fixture";
import { expect, test } from "vitest";

/*
 * Every short story, shortest first and without luck: who may get an event, whose it is, and what an
 * application does from inside of a callback. TRACE_DEPTH=1 makes each story one step longer, which
 * is the night: every order of six steps.
 */
const DEPTH = Number.parseInt(process.env.TRACE_DEPTH ?? "0", 10);

const PATIENCE = { timeout: 600_000 };

// Two lists, because every order of all of them would take minutes. The random stories mix them.
const PEOPLE: Action[] = [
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

const GROUPS: Action[] = [
  "start",
  "track",
  "ada",
  "bob",
  "out",
  "join",
  "leave",
  "grant",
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

function* listSteps(
  actions: Action[],
  length: number,
): Generator<Action[], void, undefined> {
  if (length === 0) {
    yield [];

    return;
  }

  for (const before of listSteps(actions, length - 1)) {
    for (const action of actions) {
      yield [...before, action];
    }
  }
}

const play = ({ steps, inside }: Story, launch?: Launch) => {
  const world = new World(
    launch === undefined ? { inside } : { inside, launch },
  );

  for (const step of steps) {
    world.step(step);
  }

  world.end();

  return world;
};

const blame = (story: Story, problem: string) =>
  expect.fail(`${problem}\n${JSON.stringify(story)}`);

const compare = (steps: Action[], launch?: Launch) => {
  const story: Story = { steps, inside: null };
  const world = play(story, launch);
  const truth = foldStory(steps, launch);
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

  world.close();

  return world;
};

test.each([
  { about: "traits", actions: PEOPLE },
  { about: "groups", actions: GROUPS },
])(
  "every order of start, events, people, consent and $about ends as the docs say",
  PATIENCE,
  ({ actions }) => {
    let count = 0;

    for (let length = 1; length <= 5 + DEPTH; length += 1) {
      for (const steps of listSteps(actions, length)) {
        compare(steps);
        count += 1;
      }
    }

    // A story that gets lost is lost in silence.
    const of = actions.length;

    expect(count).toBe((of ** (6 + DEPTH) - of) / (of - 1));
  },
);

test.each([
  { about: "traits", actions: PEOPLE, reactions: PEOPLE },
  {
    about: "groups",
    actions: GROUPS,
    reactions: ["join", "leave"] satisfies Action[],
  },
])(
  "whatever an application does at every callback, each law holds, with $about",
  PATIENCE,
  ({ actions, reactions }) => {
    let count = 0;

    // One from the beginning, and one where a person is known and everything is open.
    for (const start of [[], ["start", "grant", "ada"]] satisfies Action[][]) {
      for (const steps of listSteps(actions, 3 + DEPTH)) {
        for (const moment of MOMENTS) {
          for (const action of reactions) {
            const story: Story = {
              steps: [...start, ...steps],
              inside: { moment, action },
            };

            count += 1;

            const world = play(story);
            const [problem] = world.problems;

            world.close();

            if (problem !== undefined) {
              blame(story, problem);
            }
          }
        }
      }
    }

    expect(count).toBe(
      2 * actions.length ** (3 + DEPTH) * MOMENTS.length * reactions.length,
    );
  },
);

test.each(
  LAUNCHES.flatMap(({ about, launch }) => [
    { about, launch, actions: PEOPLE, others: "traits" },
    { about, launch, actions: GROUPS, others: "groups" },
  ]),
)(
  "every order with $others ends as the docs say when an earlier launch left $about",
  PATIENCE,
  ({ launch, actions }) => {
    let count = 0;

    for (let length = 1; length <= 4 + DEPTH; length += 1) {
      for (const steps of listSteps(actions, length)) {
        const world = compare(steps, launch);
        const isAsked = Object.values(world.asked).some((asked) => asked > 0);

        count += 1;

        expect(Math.max(...Object.values(world.asked))).toBeLessThanOrEqual(1);

        if (launch.heldUser === "keep" || launch.left === null) {
          const fresh = play({ steps, inside: null });

          fresh.close();
          expect(world.heard, JSON.stringify(steps)).toEqual(fresh.heard);
        }

        if (launch.heldUser === "keep") {
          expect(isAsked, JSON.stringify(steps)).toBe(false);
        }
      }
    }

    const of = actions.length;

    expect(count).toBe((of ** (5 + DEPTH) - of) / (of - 1));
  },
);

test.each(LAUNCHES)(
  "whatever an application does at every callback, each law holds when an earlier launch left $about",
  PATIENCE,
  ({ launch }) => {
    let count = 0;

    for (const steps of listSteps(PEOPLE, 3 + DEPTH)) {
      for (const moment of MOMENTS) {
        for (const action of ["ada", "bob", "out", "deny"] satisfies Action[]) {
          const story: Story = {
            steps: ["start", ...steps],
            inside: { moment, action },
          };

          count += 1;

          const world = play(story, launch);
          const [problem] = world.problems;

          world.close();

          if (problem !== undefined) {
            blame(story, problem);
          }
        }
      }
    }

    expect(count).toBe(PEOPLE.length ** (3 + DEPTH) * MOMENTS.length * 4);
  },
);

test.each(
  [{ about: "nobody", launch: undefined }, ...LAUNCHES].flatMap(
    ({ about, launch }) => [
      { about, launch, actions: PEOPLE, others: "traits" },
      { about, launch, actions: GROUPS, others: "groups" },
    ],
  ),
)(
  "over slow providers each law holds, and a flush from inside of any callback has drained only when all of before is done, with $others, when an earlier launch left $about",
  PATIENCE,
  async ({ launch, actions }) => {
    let count = 0;
    let drained = 0;

    for (const start of [[], ["start", "grant", "ada"]] satisfies Action[][]) {
      for (const steps of listSteps(actions, 2 + DEPTH)) {
        for (const moment of MOMENTS) {
          for (const isPatient of [false, true]) {
            const story: Story = {
              steps: [...start, ...steps],
              inside: { moment, action: "flush" },
            };

            const world = new World({
              inside: story.inside,
              isSlow: true,
              ...(launch === undefined ? {} : { launch }),
            });

            for (const step of story.steps) {
              world.act(step);

              if (isPatient) {
                await world.settle();
              }
            }

            await world.settle();
            world.end();
            world.close();
            count += 1;
            drained += world.drained;

            const [problem] = world.problems;

            if (problem !== undefined) {
              blame(story, problem);
            }
          }
        }
      }
    }

    expect(count).toBe(2 * actions.length ** (2 + DEPTH) * MOMENTS.length * 2);
    expect(drained).toBeGreaterThan(count / 4);
  },
);
