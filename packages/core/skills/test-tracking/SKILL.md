---
name: test-tracking
description: "Use when writing unit or component tests for code that tracks analytics events with `@priemskiyyy/trace`: checking which events, identity calls and consent switches reached a destination, testing redaction and consent rules, simulating a slow or failing provider, controlling time with fake timers, and rendering components under a TraceProvider, all over the mock adapter instead of mocking track. Not for testing an adapter you wrote (write-adapter)."
metadata:
  purpose: "Teach how to test tracking code through a real Trace over the mock adapter, so validation, redaction, routing, consent and identity planning stay under test, instead of mocking track or a provider SDK."
  type: core
  library: "@priemskiyyy/trace"
  library_version: "0.1.0"
sources:
  - src/mock/createMockAdapter.ts
  - src/mock/types/MockAdapterOptions.ts
  - src/mock/types/MockSession.ts
  - src/mock/types/MockTrack.ts
  - priemskiyyy/trace:docs/testing.md
  - priemskiyyy/trace:docs/privacy.md
requires:
  - trace-runtime
---

# Testing tracking code

Read trace-runtime first. `createMockAdapter` from `@priemskiyyy/trace/mock` is an adapter that records every call and answers as the test says. Put it behind a real Trace, so each destination receives the frozen event exactly as a real one would. The event arrives after validation, redaction, routing, consent and identity planning, so your registry, privacy options and routing stay the code under test.

## Rules

- Build the application's Trace over `createMockAdapter()` and assert on what `mock.sessions` received, never on calls to `track` (Setup).
- Create one Trace per test, start it in the test, and dispose it with `onTestFinished` (Setup).
- Await `receipt.settled` before asserting, and settle a held track first (Simulate a slow or failing provider).
- Assert redaction as a missing key plus a `redacted` loss, never as a masked value (Assert on the event, identity calls and outcome).
- Drive the buffer and the timeout with the Trace's `now` and fake timers, because the mock never times out (Simulate a slow or failing provider).
- In a component test, assert after rendering, not on the first render (Test components under a provider).

## Setup

```ts
// src/createTrace.ts
import type { AnalyticsAdapter } from "@priemskiyyy/trace";
import { Trace } from "@priemskiyyy/trace";
import { events } from "src/events";

export const createTrace = (destinations: Record<string, AnalyticsAdapter>) =>
  new Trace({ events, destinations });
```

```ts
// src/createTrace.test.ts
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { expect, onTestFinished, test } from "vitest";
import { createTrace } from "src/createTrace";

test("a search is tracked with its query", async () => {
  const mock = createMockAdapter();
  const trace = createTrace({ mock: mock.adapter });

  onTestFinished(trace.dispose);
  trace.start();

  const receipt = trace.track("Search Performed", { query: "shoes" });

  await receipt.settled;

  expect(mock.sessions[0]?.events[0]).toMatchObject({
    name: "Search Performed",
    properties: { query: "shoes" },
  });
});
```

Production builds the Trace with the real adapters, and tests pass the mock. `onTestFinished` disposes the test's Trace even when an assertion fails. `createMockAdapter(options)` returns `{ adapter, sessions, tracks }`. Each `open` pushes a session record, which is also the destination's `native`.

## Core Patterns

### Assert on the event, identity calls and outcome

Use it to check what one destination received after validation and redaction.

```ts
import { event, Trace } from "@priemskiyyy/trace";
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { expect, onTestFinished, test } from "vitest";

test("a sensitive key is removed and reported", async () => {
  const mock = createMockAdapter();
  const trace = new Trace({
    events: {
      "Checkout Started": event<{ cartId: string; apiToken: string }>(),
    },
    destinations: { mock: mock.adapter },
  });

  onTestFinished(trace.dispose);
  trace.start();
  trace.user({ id: "ada" });

  const status = await trace.track("Checkout Started", {
    cartId: "cart_1",
    apiToken: "secret",
  }).settled;

  expect(mock.sessions[0]?.events[0]?.properties).toEqual({ cartId: "cart_1" });
  expect(mock.sessions[0]?.identity).toEqual([
    { kind: "identify", user: { id: "ada" } },
  ]);
  expect(status).toMatchObject({
    state: "settled",
    outcomes: {
      mock: {
        status: "submitted",
        losses: [{ path: "properties.apiToken", reason: "redacted" }],
      },
    },
  });
});
```

- A key the `redact` option names is removed, never masked, and listed as a `redacted` loss on the outcome.
- By default `redact` names every key that `isSensitiveKey` matches.
- That covers keys such as `apiToken`, `password` and `authorization`. It does not cover `email`.

| Record                          | Holds                                                                                                                |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `mock.sessions[n].events`       | Every frozen event the session's track received, each with its id, name, properties, context, identity and timestamp |
| `mock.sessions[n].identity`     | Every identify, traits, group and reset call, in order, such as `{ kind: "identify", user: { id: "ada" } }`          |
| `mock.sessions[n].collection`   | Each collection switch: false for off, true for on                                                                   |
| `mock.sessions[n].flushes`      | Each flush call                                                                                                      |
| `mock.sessions[n].disposeCount` | How many times the session's dispose ran                                                                             |
| `mock.tracks`                   | Every track call across sessions, in order, each with settle and fail                                                |

### Simulate a slow or failing provider

Use it to test what your code does while a provider is slow, or after it fails.

```ts
import { event, Trace } from "@priemskiyyy/trace";
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { expect, onTestFinished, test } from "vitest";

test("a provider failure is an outcome, not an exception", async () => {
  const mock = createMockAdapter({ hold: true });
  const trace = new Trace({
    events: { "App Opened": event() },
    destinations: { mock: mock.adapter },
  });

  onTestFinished(trace.dispose);
  trace.start();

  const receipt = trace.track("App Opened");

  expect(receipt.status.get().state).toBe("pending");

  mock.tracks[0]?.fail(new Error("network down"));

  expect(await receipt.settled).toMatchObject({
    state: "settled",
    outcomes: { mock: { status: "failed" } },
  });
});
```

- A provider failure becomes a `failed` outcome on the receipt, not an exception in the test.
- The mock never guards itself after disposal.
- The mock never times out on its own.
- For the buffer and the timeout, pass `now` to the Trace and use the test runner's fake timers.

| Option       | Simulates                                                                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hold`       | Each track waits until the test calls `mock.tracks[n].settle(result)` or `mock.tracks[n].fail(error)`. A settle without a result answers submitted |
| `identity`   | With false, the session has no identify, traits, group or reset, like an HTTP destination                                                          |
| `collection` | With false, the session has no collection switch                                                                                                   |
| `flush`      | With false, the session has no flush. With "hold", each flush waits for `mock.sessions[n].flushes[m].settle()`                                     |
| `onOpen`     | Runs at every open. Throw to fail the start                                                                                                        |
| `onTrack`    | Runs at every track. Throw, or answer a result such as `{ status: "dropped", reason: "provider-filtered" }`                                        |
| `onIdentity` | Runs at every identity call. What it throws or answers is the call's answer                                                                        |
| `name`       | The adapter's name, "mock" by default                                                                                                              |

### Test that consent gates a destination

Use it to check that a gated destination receives nothing until its purpose is granted.

```ts
import { event, Trace } from "@priemskiyyy/trace";
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { expect, onTestFinished, test } from "vitest";

test("nothing reaches a gated destination before consent", async () => {
  const mock = createMockAdapter();
  const trace = new Trace({
    events: { "App Opened": event() },
    destinations: { research: mock.adapter },
    consent: { research: ["analytics"] },
  });

  onTestFinished(trace.dispose);
  trace.start();

  expect(trace.track("App Opened").status.get()).toMatchObject({
    state: "dropped",
    reason: "consent",
  });
  expect(mock.sessions[0]?.collection).toEqual([false]);

  trace.consent.set({ analytics: "granted" });
  await trace.track("App Opened").settled;

  expect(mock.sessions[0]?.events).toHaveLength(1);
  expect(mock.sessions[0]?.collection).toEqual([false, true]);
});
```

- Before the grant, a track to the gated destination reads `dropped` with reason `consent`.
- The session's collection record shows the provider's own switch: `[false]` at start, then `[false, true]` after the grant.

### Test components under a provider

Use it for a component that tracks or reads Trace values through a binding.

- Render with the binding's `TraceProvider` over a mock-backed Trace. Nothing needs mocking at module level, because every binding takes the Trace as a prop.
- In Vue, Solid and Svelte the status composables read the placeholder until the component mounts: `idle` for a status, and `unknown` for consent. React reads the current values at once, except during hydration.
- Assert after rendering, not on the first render.
- Hooks outside a provider throw `TraceError` with code `INVALID_CONFIGURATION`.

## Common Mistakes

### HIGH: Mocking `track` or the provider SDK

Wrong:

```ts
import { expect, test, vi } from "vitest";
import { trace } from "src/trace";

test("tracks the search", () => {
  const track = vi.spyOn(trace, "track");

  trace.track("Search Performed", { query: "shoes" });

  expect(track).toHaveBeenCalledWith("Search Performed", { query: "shoes" });
});
```

Correct:

```ts
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { expect, onTestFinished, test } from "vitest";
import { createTrace } from "src/createTrace";

test("tracks the search", async () => {
  const mock = createMockAdapter();
  const trace = createTrace({ mock: mock.adapter });

  onTestFinished(trace.dispose);
  trace.start();

  await trace.track("Search Performed", { query: "shoes" }).settled;

  expect(mock.sessions[0]?.events[0]).toMatchObject({
    name: "Search Performed",
    properties: { query: "shoes" },
  });
});
```

A spy on `track` passes for an event the schema refuses, a key `redact` removes, or a route that sends it nowhere. Mocking the provider SDK with `vi.mock("posthog-js")` tests the adapter's mapping instead of your code. Source: docs/testing.md.

### HIGH: Asserting on the masked value of a redacted key

Wrong:

```ts
import { event, Trace } from "@priemskiyyy/trace";
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { expect, onTestFinished, test } from "vitest";

test.fails("the token arrives masked", async () => {
  const mock = createMockAdapter();
  const trace = new Trace({
    events: {
      "Checkout Started": event<{ cartId: string; apiToken: string }>(),
    },
    destinations: { mock: mock.adapter },
  });

  onTestFinished(trace.dispose);
  trace.start();

  await trace.track("Checkout Started", {
    cartId: "cart_1",
    apiToken: "secret",
  }).settled;

  expect(mock.sessions[0]?.events[0]?.properties).toEqual({
    cartId: "cart_1",
    apiToken: "[Redacted]",
  });
});
```

Correct:

```ts
import { event, Trace } from "@priemskiyyy/trace";
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { expect, onTestFinished, test } from "vitest";

test("the token is removed and reported", async () => {
  const mock = createMockAdapter();
  const trace = new Trace({
    events: {
      "Checkout Started": event<{ cartId: string; apiToken: string }>(),
    },
    destinations: { mock: mock.adapter },
  });

  onTestFinished(trace.dispose);
  trace.start();

  const status = await trace.track("Checkout Started", {
    cartId: "cart_1",
    apiToken: "secret",
  }).settled;

  expect(mock.sessions[0]?.events[0]?.properties).toEqual({ cartId: "cart_1" });
  expect(status).toMatchObject({
    outcomes: {
      mock: { losses: [{ path: "properties.apiToken", reason: "redacted" }] },
    },
  });
});
```

The Wrong test fails, which `test.fails` marks here: Trace removes the key and reports a `redacted` loss. The devtools display a masked value only on screen. Source: docs/privacy.md#redacting-by-key.

### HIGH: Asserting before the receipt settles

Wrong:

```ts
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { expect, onTestFinished, test } from "vitest";
import { createTrace } from "src/createTrace";

test("a signed-in search is tracked", () => {
  const mock = createMockAdapter();
  const trace = createTrace({ mock: mock.adapter });

  onTestFinished(trace.dispose);
  trace.start();
  trace.user({ id: "ada" });
  trace.track("Search Performed", { query: "shoes" });

  expect(mock.sessions[0]?.events).toHaveLength(1);
});
```

Correct:

```ts
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { expect, onTestFinished, test } from "vitest";
import { createTrace } from "src/createTrace";

test("a signed-in search is tracked", async () => {
  const mock = createMockAdapter();
  const trace = createTrace({ mock: mock.adapter });

  onTestFinished(trace.dispose);
  trace.start();
  trace.user({ id: "ada" });

  await trace.track("Search Performed", { query: "shoes" }).settled;

  expect(mock.sessions[0]?.events).toHaveLength(1);
});
```

The Wrong test passes only while every step answers at once. An identity step that takes a turn, such as an identify that returns a promise, or a destination that opens later, leaves `mock.sessions[0]?.events` empty right after `track`. A held track is recorded, but its receipt stays `pending` until the test settles it. Source: src/mock/createMockAdapter.ts.

### MEDIUM: Expecting a session before `start`

`mock.sessions` stays empty until `trace.start()`, and events tracked before it wait in the buffer. Start the Trace in the test, or in `beforeEach`. Source: docs/flush.md#start.

### MEDIUM: One Trace for the whole test file

A Trace shared across tests carries the previous test's user, traits, consent and buffered events into the next one. An undisposed Trace also keeps its timers. Create one per test and dispose it with `onTestFinished`. Source: docs/testing.md#dispose-between-tests.

## Completion

- Search the test files for `vi.spyOn(trace` and `vi.mock(` of a provider SDK. Each hit should be a test over `createMockAdapter()` that asserts on `mock.sessions`; rewrite any hit as in Setup.
- Run the tests with vitest. A failure right after `track` means the test asserts before the receipt settles: await `receipt.settled`, and settle a held track first.
- Check that every test calls `onTestFinished(trace.dispose)` before `trace.start()`. Add it where missing.
- Check that each redaction test expects the key to be missing and a `redacted` loss on the outcome. Replace any `"[Redacted]"` expectation.
