import { createMockAdapter } from "src/mock/createMockAdapter";
import { event } from "src/utils/event";
import { Trace } from "src/utils/Trace";
import { expect, test } from "vitest";

const events = { "App Opened": event() };

// Only keeps a loop from hanging the run.
const BOUND = 1_000;

const createFailing = (count: number) => {
  const world = { opens: 0 };

  const destinations = Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      `broken${index}`,
      createMockAdapter({
        onOpen: () => {
          world.opens += 1;

          throw new Error("The SDK is not initialized.");
        },
      }).adapter,
    ]),
  );

  return { world, trace: new Trace({ events, destinations }) };
};

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

test.each([1, 2, 6])(
  "a diagnostics listener that starts again on every failure costs two attempts for each of %i destinations that keep failing",
  (count) => {
    const { world, trace } = createFailing(count);

    trace.diagnostics.events.subscribe(({ type }) => {
      if (type === "destination failed" && world.opens < BOUND) {
        trace.start();
      }
    });
    trace.start();

    expect(world.opens).toBe(2 * count);

    trace.start();

    expect(world.opens).toBe(4 * count);
  },
);

test("status listeners that start again on every failure cost two attempts for each destination", () => {
  const { world, trace } = createFailing(4);

  for (const name of ["broken0", "broken1", "broken2", "broken3"]) {
    const { status } = trace.destination(name);

    status.subscribe(() => {
      if (status.get().state === "failed" && world.opens < BOUND) {
        trace.start();
      }
    });
  }

  trace.start();

  expect(world.opens).toBe(8);
});

test("a start made by a diagnostics listener ends too when every failure starts again", () => {
  const { world, trace } = createFailing(3);

  trace.diagnostics.events.subscribe(({ type }) => {
    if (world.opens < BOUND) {
      trace.start();
    }

    return type;
  });
  trace.user({ id: "ada" });

  expect(world.opens).toBe(6);
});

test("a listener that initializes each SDK as it hears it fail opens all of them with one start, also from inside a listener", () => {
  const initialized = new Set<string>();

  const createWaiting = (name: string) =>
    createMockAdapter({
      onOpen: () => {
        if (!initialized.has(name)) {
          throw new Error("The SDK is not initialized.");
        }
      },
    }).adapter;

  const trace = new Trace({
    events,
    destinations: {
      first: createWaiting("first"),
      second: createWaiting("second"),
      third: createWaiting("third"),
    },
  });

  trace.diagnostics.events.subscribe(({ type, destination }) => {
    if (type === "user changed") {
      trace.start();
    }

    if (type === "destination failed" && destination !== null) {
      initialized.add(destination.name);
      trace.start();
    }
  });
  trace.user({ id: "ada" });

  expect(
    trace.diagnostics.get().destinations.map(({ status }) => status.state),
  ).toEqual(["ready", "ready", "ready"]);
});

test.each([0, 2])(
  "a snapshot listener that starts again on every change hears an end, with %i destinations that keep failing",
  async (count) => {
    const { world, trace } = createFailing(count);
    let calls = 0;

    trace.diagnostics.subscribe(() => {
      calls += 1;

      if (calls < BOUND) {
        trace.start();
      }
    });
    trace.start();
    await nextTask();

    expect(calls).toBe(1);
    expect(world.opens).toBe(2 * count);
  },
);
