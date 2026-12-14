---
name: test-tracking
description: "Use when writing unit or component tests for code that tracks through Trace (@priemskiyyy/trace): createMockAdapter from @priemskiyyy/trace/mock with hold, identity, collection, flush, onOpen, onTrack and onIdentity, asserting on the frozen events, identity calls and collection switches a destination received, awaiting receipt.settled, driving a slow or failing provider, fake timers with now, disposing between tests, and rendering components under a TraceProvider over a mock-backed Trace. Not for testing an adapter you wrote (write-adapter)."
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

Read trace-runtime first. `createMockAdapter` from `@priemskiyyy/trace/mock` is an adapter that records every call and answers as the test says. Put it behind a real Trace: each destination then receives the frozen event exactly as a real one would, after validation, redaction, routing, consent and identity planning, and your registry, privacy options and routing stay the code under test.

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

Production builds the Trace with the real adapters; tests pass the mock. `onTestFinished` disposes the test's Trace even when an assertion fails. `createMockAdapter(options)` returns `{ adapter, sessions, tracks }`: each `open` pushes a session record, which is also the destination's `native`.

## Core Patterns

### Assert on what the destination received

| Record                          | Holds                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `mock.sessions[n].events`       | Every frozen event the session's `track` received, with `id`, `name`, `properties`, `context`, `identity` and `timestamp` |
| `mock.sessions[n].identity`     | Every `identify`, `traits`, `group` and `reset`, in order, such as `{ kind: "identify", user: { id: "ada" } }`            |
| `mock.sessions[n].collection`   | Each collection switch: `false` for off, `true` for on                                                                    |
| `mock.sessions[n].flushes`      | Each `flush` call                                                                                                         |
| `mock.sessions[n].disposeCount` | How many times the session's `dispose` ran                                                                                |
| `mock.tracks`                   | Every `track` across sessions, in order, each with `settle` and `fail`                                                    |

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

A key the `redact` option names (by default any key `isSensitiveKey` matches, such as `apiToken`, `password` or `authorization`, but not `email`) is removed, never masked, and listed as a `redacted` loss on the outcome.

### Drive a slow or failing provider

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

| Option       | Simulates                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| `hold`       | Each `track` waits for `mock.tracks[n].settle(result)` or `.fail(error)`                                      |
| `identity`   | `false` leaves `identify`, `traits`, `group` and `reset` out, like an HTTP destination                        |
| `collection` | `false` leaves `collection` out                                                                               |
| `flush`      | `false` leaves `flush` out; `"hold"` makes each flush wait for `mock.sessions[n].flushes[m].settle()`         |
| `onOpen`     | Runs at every `open`; throw to fail the start                                                                 |
| `onTrack`    | Runs at every `track`; throw, or answer a result such as `{ status: "dropped", reason: "provider-filtered" }` |
| `onIdentity` | Runs at every identity call; what it throws or answers is the call's answer                                   |
| `name`       | The adapter's name, `"mock"` by default                                                                       |

The mock never guards itself after disposal and never times out on its own. For the buffer and the timeout, pass `now` to the Trace and use the test runner's fake timers.

### Test consent and identity rules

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

### Test components under a provider

Render with the binding's `TraceProvider` over a mock-backed Trace. Nothing needs mocking at module level, because every binding takes the Trace as a prop. In Vue, Solid and Svelte the status composables read `idle`, and consent `unknown`, until the component mounts; React reads the current values at once, except during hydration. Assert after rendering, not on the first render. Hooks outside a provider throw `TraceError` `INVALID_CONFIGURATION`.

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

Correct: build the Trace with `createMockAdapter()` as in Setup and assert on `mock.sessions[0]?.events`. A spy on `track` passes for an event the schema refuses, a key `redact` removes or a route that sends it nowhere, and `vi.mock("posthog-js")` tests the adapter's mapping instead of your code. Source: docs/testing.md.

### HIGH: Asserting on the masked value of a redacted key

`expect(properties).toEqual({ cartId: "cart_1", apiToken: "[Redacted]" })` fails: Trace removes the key and reports a `redacted` loss. The devtools display a masked value only on screen. Source: docs/privacy.md#redacting-by-key.

### HIGH: Asserting before the receipt settles

A destination that opens later or an identity step that takes a turn leaves `mock.sessions[0]?.events` empty right after `track`, and a held track is recorded but leaves its receipt `pending`. Await `receipt.settled`, settling a held track first. Source: src/mock/createMockAdapter.ts.

### MEDIUM: Expecting a session before `start`

`mock.sessions` stays empty until `trace.start()`, and events tracked before it wait in the buffer. Start the Trace in the test, or in `beforeEach`. Source: docs/flush.md#start.

### MEDIUM: One Trace for the whole test file

A Trace shared across tests carries the previous test's user, traits, consent and buffered events into the next one, and an undisposed Trace keeps its timers. Create one per test and dispose it with `onTestFinished`. Source: docs/testing.md#dispose-between-tests.

## Completion

- Tests build the application's Trace over `createMockAdapter()` and assert on what `mock.sessions` received, not on calls to `track`.
- Each test awaits `receipt.settled` (or settles held tracks) before asserting, and disposes its Trace.
- Redaction is asserted as a missing key plus a `redacted` loss.
