import { createMockAdapter } from "src/mock/createMockAdapter";
import type { MockSession } from "src/mock/types/MockSession";
import { event } from "src/utils/event";
import { Trace } from "src/utils/Trace";
import { expect, test } from "vitest";

const events = {
  "Plan Upgraded": event<{ plan: string }>(),
  "Signed Up": event<{ id: string }>(),
};

const getSteps = (session: MockSession | undefined) =>
  (session?.identity ?? []).map((call) => {
    if (call.kind === "identify") {
      return `identify ${call.user.id}`;
    }

    return call.kind === "traits"
      ? `traits ${JSON.stringify(call.set)}`
      : call.kind;
  });

type Listenable = Pick<Trace<typeof events, never>, "events" | "diagnostics">;

const listenWith = {
  "an events listener": (trace: Listenable, act: () => void) =>
    trace.events.subscribe(act),
  "a listener of accepted events": (trace: Listenable, act: () => void) =>
    trace.diagnostics.events.subscribe(({ type }) => {
      if (type === "event accepted") {
        act();
      }
    }),
};

test.each(Object.entries(listenWith))(
  "a trait set from %s reaches the provider after the event, and stays",
  (_, listen) => {
    const mock = createMockAdapter();

    const trace = new Trace({
      events,
      destinations: { product: mock.adapter },
    });

    trace.start();
    trace.user({ id: "ada", traits: { plan: "free" } });
    listen(trace, () => trace.traits({ plan: "pro" }));
    trace.track("Plan Upgraded", { plan: "pro" });

    expect(getSteps(mock.sessions[0])).toEqual([
      "identify ada",
      'traits {"plan":"free"}',
      'traits {"plan":"pro"}',
    ]);
    expect(mock.sessions[0]?.events[0]?.identity.traits).toEqual({
      plan: "free",
    });
  },
);

test.each(Object.entries(listenWith))(
  "a sign-in from %s reaches the provider after the anonymous event, without a reset",
  (_, listen) => {
    const mock = createMockAdapter();

    const trace = new Trace({
      events,
      destinations: { product: mock.adapter },
    });

    trace.start();
    listen(trace, () => trace.user({ id: "ada" }));
    trace.track("Signed Up", { id: "ada" });

    expect(getSteps(mock.sessions[0])).toEqual(["identify ada"]);
    expect(mock.sessions[0]?.events[0]?.identity.user).toBeNull();
  },
);

test("a sign-in from inside the first destination's track reaches the second one after its event", () => {
  const first = createMockAdapter({ onTrack: () => trace.user({ id: "ada" }) });
  const second = createMockAdapter();

  const trace = new Trace({
    events,
    destinations: { first: first.adapter, second: second.adapter },
  });

  trace.start();
  trace.track("Signed Up", { id: "ada" });

  for (const { sessions } of [first, second]) {
    expect(getSteps(sessions[0])).toEqual(["identify ada"]);
    expect(sessions[0]?.events[0]?.identity.user).toBeNull();
  }
});

test("a sign-in from a routing function reaches every provider, those that do not get the event included", () => {
  const chosen = createMockAdapter();
  const other = createMockAdapter();

  const trace = new Trace({
    events,
    destinations: { chosen: chosen.adapter, other: other.adapter },
    defaults: {
      to: () => {
        trace.user({ id: "ada" });

        return ["chosen"];
      },
    },
  });

  trace.start();
  trace.track("Signed Up", { id: "ada" });

  expect(getSteps(chosen.sessions[0])).toEqual(["identify ada"]);
  expect(getSteps(other.sessions[0])).toEqual(["identify ada"]);
});

test("an event tracked by the routing function of another one leaves the provider at the current user", () => {
  const mock = createMockAdapter();
  let isNested = false;

  const trace = new Trace({
    events,
    destinations: { product: mock.adapter },
    defaults: {
      to: (): "product"[] => {
        if (!isNested) {
          isNested = true;
          trace.user({ id: "ada" });
          trace.track("Plan Upgraded", { plan: "pro" });
        }

        return ["product"];
      },
    },
  });

  trace.start();
  trace.track("Signed Up", { id: "ada" });

  expect(
    mock.sessions[0]?.events.map(({ name, identity }) => [name, identity.user]),
  ).toEqual([
    ["Plan Upgraded", { id: "ada" }],
    ["Signed Up", null],
  ]);
  expect(getSteps(mock.sessions[0]).at(-1)).toBe("identify ada");
});

test("a flush from an events listener waits for the sign-in made right before it", async () => {
  let finish = () => {};

  const mock = createMockAdapter({
    onIdentity: () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  });

  const trace = new Trace({ events, destinations: { product: mock.adapter } });
  const flushed: string[] = [];

  trace.start();
  trace.events.subscribe(() => {
    trace.user({ id: "ada" });
    trace
      .flush()
      .then(({ destinations }) =>
        flushed.push(destinations["product"]?.status ?? "none"),
      );
  });
  trace.track("Signed Up", { id: "ada" });
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(getSteps(mock.sessions[0])).toEqual(["identify ada"]);
  expect(flushed).toEqual([]);

  finish();
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(flushed).toEqual(["flushed"]);
});
