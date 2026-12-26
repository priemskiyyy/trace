import { isDeepStrictEqual } from "node:util";
import type { IdentityStep } from "src/types/internal/IdentityStep";
import type { IdentityTarget } from "src/types/internal/IdentityTarget";
import { assertUnreachable } from "src/utils/common/assertUnreachable";
import { IdentityState } from "src/utils/internal/identity/IdentityState";
import { planIdentity } from "src/utils/internal/identity/planIdentity";
import { expect, test } from "vitest";

// A slow machine that does other things as well has not broken a law.
const PATIENCE = { timeout: 600_000 };

/*
 * Every short way from one identity to another, against a provider that does only what it is told.
 *
 *   ada with a plan, applied -> bob         // reset, identify bob: nothing of ada is left
 *   anonymous with a plan, applied -> ada   // identify ada, no reset: it is the same person
 *   nobody knows what is applied -> ada     // reset first, whatever is there
 *
 * How the oracle knows: users.md, "What each provider receives", says what a provider holds when all
 * steps are done. That is the identity itself, whatever the way to it was.
 */

type Change =
  | { op: "user"; id: string | null }
  | { op: "trait"; key: string; value: string | null }
  | { op: "group"; id: string | null; traits: Record<string, unknown> };

const CHANGES: Change[] = [
  { op: "user", id: "ada" },
  { op: "user", id: "bob" },
  { op: "user", id: null },
  { op: "trait", key: "plan", value: "pro" },
  { op: "trait", key: "plan", value: "free" },
  { op: "trait", key: "plan", value: null },
  { op: "trait", key: "role", value: "admin" },
  { op: "group", id: "w_1", traits: { tier: "team" } },
  { op: "group", id: "w_1", traits: { tier: null } },
  { op: "group", id: "w_1", traits: {} },
  { op: "group", id: "w_2", traits: {} },
  { op: "group", id: null, traits: {} },
];

const ALL = { reset: true, identify: true, traits: true, group: true };

/** A provider keeps the traits of a group with the group, also when its member leaves. */
type Held = {
  user: string | null;
  traits: Map<string, unknown>;
  group: string | null;
  groups: Map<string, Map<string, unknown>>;
};

const forget = (groups: Held["groups"]): Held => ({
  user: null,
  traits: new Map(),
  group: null,
  groups,
});

const merge = (held: Map<string, unknown>, update: Record<string, unknown>) =>
  new Map(
    [...held, ...Object.entries(update)].filter(
      ([key, value]) => value !== null && update[key] !== null,
    ),
  );

const applyChange = (state: IdentityState, change: Change) => {
  if (change.op === "user") {
    state.setUser(change.id === null ? null : { id: change.id });
  } else if (change.op === "trait") {
    state.setTraits({ [change.key]: change.value });
  } else if (change.op === "group") {
    state.setGroup(
      "workspace",
      change.id === null ? null : { id: change.id, traits: change.traits },
    );
  } else {
    assertUnreachable(change);
  }
};

const applyStep = (held: Held, step: IdentityStep): Held => {
  if (step.kind === "reset") {
    return forget(held.groups);
  }

  if (step.kind === "identify") {
    return { ...held, user: step.user.id };
  }

  if (step.kind === "traits") {
    const traits = new Map([...held.traits, ...Object.entries(step.set)]);

    for (const key of step.remove) {
      traits.delete(key);
    }

    return { ...held, traits };
  }

  if (step.kind === "group") {
    const { id, traits } = step.group;

    if (id === null) {
      return { ...held, group: null };
    }

    const known = merge(held.groups.get(id) ?? new Map(), traits);

    return {
      ...held,
      group: id,
      groups: new Map([...held.groups, [id, known]]),
    };
  }

  return assertUnreachable(step);
};

/** What the provider holds, beside what the docs say it has to. Of a group's traits only those the member set or removed. */
const compare = (held: Held, state: IdentityState) => {
  const { user, traits } = state.snapshot();
  const group = state.target().groups["workspace"] ?? null;
  const known = held.groups.get(group?.id ?? "") ?? new Map<string, unknown>();
  const named = Object.keys(group?.traits ?? {});

  return {
    held: {
      user: held.user,
      traits: Object.fromEntries(held.traits),
      group: held.group,
      groupTraits: named.map((key) => known.get(key) ?? null),
    },
    truth: {
      user: user?.id ?? null,
      traits,
      group: group?.id ?? null,
      groupTraits: named.map((key) => group?.traits[key]),
    },
  };
};

function* listStories(length: number): Generator<Change[], void, undefined> {
  if (length === 0) {
    yield [];

    return;
  }

  for (const before of listStories(length - 1)) {
    yield before;

    if (before.length === length - 1) {
      for (const change of CHANGES) {
        yield [...before, change];
      }
    }
  }
}

/** Plays a story, and brings the provider up to date at the moments the bits of `stops` name, and at the end. */
const play = (story: Change[], stops: number, stranger: Held | null) => {
  const state = new IdentityState();

  let applied: IdentityTarget | null =
    stranger === null ? state.target() : null;

  let held = stranger ?? forget(new Map());
  const kinds: string[] = [];

  const catchUp = () => {
    const { steps, next } = planIdentity(applied, state.target(), ALL);

    held = steps.reduce(applyStep, held);
    applied = next;
    kinds.push(...steps.map(({ kind }) => kind));

    return next;
  };

  for (const [at, change] of story.entries()) {
    applyChange(state, change);

    if ((stops & (1 << at)) !== 0) {
      catchUp();
    }
  }

  catchUp();

  return {
    ...compare(held, state),
    kinds,
    again: planIdentity(applied, state.target(), ALL).steps,
  };
};

test(
  "whatever the way, a provider ends with the identity and nothing of anybody else, and a second plan has nothing to do",
  PATIENCE,
  () => {
    let count = 0;

    for (const story of listStories(4)) {
      // The last stop is the end, which is always made.
      for (
        let stops = 0;
        stops < 2 ** Math.max(0, story.length - 1);
        stops += 1
      ) {
        const { held, truth, again } = play(story, stops, null);

        count += 1;

        if (!isDeepStrictEqual(held, truth) || again.length > 0) {
          expect(
            { held, again },
            `${JSON.stringify(story)} with the stops ${stops.toString(2)}`,
          ).toEqual({ held: truth, again: [] });
        }
      }
    }

    // Every story of up to four changes, with every choice of stops.
    expect(count).toBe(1 + 12 + 12 ** 2 * 2 + 12 ** 3 * 4 + 12 ** 4 * 8);
  },
);

test(
  "a provider whose identity is unknown is reset first, so nothing of a stranger stays",
  PATIENCE,
  () => {
    for (const story of listStories(3)) {
      const stranger: Held = {
        user: "mallory",
        traits: new Map([["role", "owner"]]),
        group: "w_9",
        groups: new Map(),
      };

      const { held, truth, kinds } = play(story, 0, stranger);

      expect(kinds[0], JSON.stringify(story)).toBe("reset");
      expect(held, JSON.stringify(story)).toEqual(truth);
    }
  },
);

test(
  "a first sign-in never resets, whatever the visitor said about themselves before",
  PATIENCE,
  () => {
    const before = CHANGES.filter(({ op }) => op !== "user");

    for (const first of before) {
      for (const second of before) {
        const story: Change[] = [first, second, { op: "user", id: "ada" }];

        for (let stops = 0; stops < 4; stops += 1) {
          expect(play(story, stops, null).kinds).not.toContain("reset");
        }
      }
    }
  },
);
