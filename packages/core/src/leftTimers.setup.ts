import { beforeEach, expect, onTestFinished } from "vitest";

/*
 * A Trace that a test leaves open goes on when its time is up, in the middle of a later test, and
 * arms a timer there. That is a red test on a slow machine only, and in the wrong place. So a test
 * that leaves a real timer behind is red itself, always.
 */
const { setTimeout: arm, clearTimeout: disarm } = globalThis;
const armed = new Set<unknown>();

// Shorter ones end with the test that waits for them.
const SHORT = 100;

Reflect.set(
  globalThis,
  "setTimeout",
  (handler: () => void, delay = 0, ...given: unknown[]) => {
    const timer = arm(() => {
      armed.delete(timer);
      Reflect.apply(handler, undefined, given);
    }, delay);

    if (delay > SHORT) {
      armed.add(timer);
    }

    return timer;
  },
);

Reflect.set(globalThis, "clearTimeout", (timer?: NodeJS.Timeout) => {
  armed.delete(timer);
  disarm(timer);
});

beforeEach(() => {
  armed.clear();

  // Registered first, so it looks after everything the test itself takes back.
  onTestFinished(() => {
    expect(armed.size, "real timers this test left behind").toBe(0);
  });
});
