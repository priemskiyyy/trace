import type { Launch } from "src/laws/World.fixture";

const LEFT = { plan: "of the earlier launch", team: "of the earlier launch" };

/** What Trace can find in a provider that kept its person over the launches. */
export const LAUNCHES: { about: string; launch: Launch }[] = [
  {
    about: "a stranger, whom Trace resets",
    launch: { left: { user: "zoe", ...LEFT }, heldUser: "reset" },
  },
  {
    about: "ada, whom Trace would reset for anybody else",
    launch: { left: { user: "ada", ...LEFT }, heldUser: "reset" },
  },
  {
    about: "nobody, although Trace would reset them",
    launch: { left: null, heldUser: "reset" },
  },
  {
    about: "a stranger, whom Trace was not told to reset",
    launch: { left: { user: "zoe", ...LEFT }, heldUser: "keep" },
  },
];
