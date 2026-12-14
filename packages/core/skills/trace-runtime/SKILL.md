---
name: trace-runtime
description: "Use when creating or driving the Trace analytics runtime (@priemskiyyy/trace): new Trace({ events, destinations, defaults, privacy, buffer, timeout }), start and retrying a destination whose start failed, track with to, context and timestamp, receipts and settled, observing trace.status, consent, a destination's status, a receipt and the trace.events stream through subscriptions instead of polling or copying values, defaults.to routing, context layers and scopes, destination(name).native, diagnostics, flush when a page hides, and dispose. Not for declaring events (declare-events), users and groups (identify-users), consent purposes (gate-consent) or per-request server tracking (track-on-server)."
metadata:
  purpose: "Teach the lifecycle of the one Trace an application owns: who creates, starts and disposes it, how events and receipts flow, how code outside components observes it through subscriptions instead of polling or copied values, and how routing, context and the native escape hatch behave."
  type: core
  library: "@priemskiyyy/trace"
  library_version: "0.1.0"
sources:
  - src/utils/Trace.ts
  - src/types/ObservableValue.ts
  - src/types/Receipt.ts
  - src/types/ReceiptStatus.ts
  - src/types/DestinationOutcome.ts
  - src/types/TraceOptions.ts
  - priemskiyyy/trace:docs/mental-model.md
  - priemskiyyy/trace:docs/configuration.md
  - priemskiyyy/trace:docs/tracking.md
  - priemskiyyy/trace:docs/receipts.md
  - priemskiyyy/trace:docs/flush.md
  - priemskiyyy/trace:docs/routing.md
  - priemskiyyy/trace:docs/context-and-scopes.md
  - priemskiyyy/trace:docs/native-access.md
  - priemskiyyy/trace:docs/devtools.md
requires:
  - declare-events
---

# The Trace runtime

Read declare-events first: the Trace is built from its registry.

One `Trace` per browser or mobile application holds named destinations, one adapter each. `track` builds an event once, validates, sanitizes and freezes it, and hands the same object to every destination it is routed to; each destination has its own buffer, identity steps and deadline, so one slow or failing provider never affects another. The application creates, starts and disposes the Trace; components, routers, the devtools and your own observers only read it.

## Setup

```ts
// src/trace.ts
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { http } from "@priemskiyyy/trace-http";
import { posthog } from "@priemskiyyy/trace-posthog";
import posthogJs from "posthog-js";
import { events } from "src/events";

posthogJs.init("phc_project_api_key", {
  api_host: "https://eu.i.posthog.com",
  opt_out_capturing_by_default: true,
});

export const trace = new Trace({
  events,
  destinations: {
    research: posthog({ sdk: posthogJs }),
    backend: http({
      request: async ({ event, signal }) => {
        const response = await fetch("/api/events", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": event.id,
          },
          body: JSON.stringify(event),
          signal,
          keepalive: true,
        });

        if (!response.ok) {
          throw new Error(`The events endpoint answered ${response.status}.`);
        }
      },
    }),
    console: console(),
  },
  consent: { research: ["analytics"] },
});
```

```ts
// src/main.ts
import { trace } from "src/trace";

trace.start();
```

The application initializes each provider SDK and passes it in; Trace never initializes, configures or closes one, and no adapter imports its SDK. PostHog starts opted out here because consent gates it (gate-consent). Constructing opens nothing, starts no timer and registers no listener, so the module is safe to import at module scope, in a test and during a server render. `start()` opens every destination; an event tracked before then waits in its destination's buffer. Every option is read once, durations are milliseconds, and an option set to `undefined` keeps its default.

| Option             | Default                                                              | Meaning                                                                                  |
| ------------------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `events`           | required                                                             | The registry (declare-events)                                                            |
| `destinations`     | required                                                             | Adapters by destination name; the names type `to`, `consent`, receipts and `destination` |
| `schema`           | none                                                                 | Validators for traits and group traits (declare-events)                                  |
| `defaults.to`      | every destination                                                    | A list of names, or a function of the finished event                                     |
| `defaults.context` | none                                                                 | Context every event carries, across user changes                                         |
| `consent`          | none                                                                 | The purposes each destination needs (gate-consent)                                       |
| `privacy.redact`   | `isSensitiveKey`                                                     | `(key, path) => boolean`; a named key is removed wherever it appears                     |
| `privacy.limits`   | `depth: 6`, `breadth: 50`, `stringLength: 2000`, `totalSize: 200000` | Bounds on properties, context, traits and group traits                                   |
| `buffer`           | `capacity: 100`, `maxAge: 30000`                                     | Events each destination holds until it is ready                                          |
| `timeout`          | 5000                                                                 | How long one provider call may take                                                      |
| `now`              | `Date.now`                                                           | The clock, for tests                                                                     |

The constructor throws `TraceError` `INVALID_CONFIGURATION` for options that cannot work, such as `consent` or `defaults.to` naming a destination you never configured; the message names the option. Nothing else in the runtime throws into your code except `destination(name)` for a name you never configured.

## Core Patterns

### Start again after a destination failed to open

```ts
import { event, Trace } from "@priemskiyyy/trace";
import { posthog } from "@priemskiyyy/trace-posthog";
import posthogJs from "posthog-js";

const trace = new Trace({
  events: { "App Opened": event() },
  destinations: { research: posthog({ sdk: posthogJs }) },
});

trace.start();
trace.track("App Opened");

export const handlePostHogReady = () => {
  posthogJs.init("phc_project_api_key", {
    api_host: "https://eu.i.posthog.com",
  });
  trace.start();
};
```

`start()` never throws. A destination whose SDK is not initialized fails its start with `TraceError` `NOT_INITIALIZED`, or `UNSUPPORTED` when the SDK is configured in a way the adapter cannot honor, never because of the network. Calling `start()` again retries only the failed destinations, and the events that waited are delivered while they are still in the buffer: 100 events for up to 30 seconds by default, after which they are `dropped: buffer-expired`, or `skipped: start-failed` when the destination's start failed and it never opened. `start()` after `dispose()` does nothing.

### Track in handlers; read the receipt only when it matters

```ts
import { trace } from "src/trace";

export const handleSearchSubmit = async (
  query: string,
  showOfflineBanner: () => void,
) => {
  const receipt = trace.track("Search Performed", { query });
  const status = await receipt.settled;

  if (
    status.state === "settled" &&
    status.outcomes.backend?.status === "failed"
  ) {
    showOfflineBanner();
  }
};
```

`track(name, properties, options)` is synchronous, never throws and answers a receipt at once: `id` (the event's id, the idempotency key every destination receives), `status` (an observable) and `settled` (a promise that never rejects). Most code ignores the receipt. The options are `to` (exactly these destinations, replacing `defaults.to`), `context` (the last context layer) and `timestamp` (epoch milliseconds, for an event tracked after the fact).

| Receipt state | Meaning                                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------- |
| `dropped`     | The event reached no destination; `reason` says why. Decided before `track` returns                               |
| `pending`     | Handed to its destinations; `outcomes` holds `null` for each destination still working                            |
| `settled`     | Every destination it was handed to has an outcome: `submitted`, `dropped`, `skipped`, `failed` or `indeterminate` |

A destination that consent had closed when the event was accepted has no slot in `outcomes`. Read [receipts and outcomes](references/receipts.md) before branching on a reason, an evidence value or a loss.

Track in event handlers and router listeners, never while rendering: a render can run more than once, and each run would send the event again.

### Observe through subscriptions, never by polling or copying

```ts
import { trace } from "src/trace";

const backend = trace.destination("backend");

const handleBackendStatus = () => {
  const status = backend.status.get();

  if (status.state === "failed") {
    console.warn("The backend destination did not open", status.error);
  }
};

handleBackendStatus();

export const stopWatchingBackend =
  backend.status.subscribe(handleBackendStatus);
```

| Observable                       | `subscribe(listener)` calls back with | Use it for                                           |
| -------------------------------- | ------------------------------------- | ---------------------------------------------------- |
| `trace.status`                   | nothing: read `get()`                 | `idle`, `started` or `disposed`                      |
| `trace.consent`                  | nothing: read `get()`                 | the decision for each purpose                        |
| `trace.destination(name).status` | nothing: read `get()`                 | `idle`, `ready`, `failed` (with `error`), `disposed` |
| `receipt.status`                 | nothing: read `get()`                 | each outcome as it lands                             |
| `trace.diagnostics`              | nothing: read `get()`                 | a frozen snapshot of counts and states               |
| `trace.diagnostics.events`       | each diagnostic event                 | a timeline that carries no values                    |
| `trace.events`                   | each accepted event, frozen           | forwarding events to your own observer               |

Every `subscribe` returns its unsubscribe function, never calls back at once and never replays, so read `get()` first when the current value matters. Statuses are interned objects that compare by identity. Subscribing opens nothing, starts no timer and tracks nothing, and after `dispose()` every listener is released and a new `subscribe` does nothing. A listener that throws is isolated from the others. In components, use the framework binding (react-tracking, vue-tracking, solid-tracking, svelte-tracking); its hooks subscribe for you.

`trace.events` delivers every accepted event after acceptance and before any destination receives it, sanitized and with its identity, context and time; an event dropped at acceptance never reaches it.

### Route events per destination

```ts
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { http } from "@priemskiyyy/trace-http";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: {
    backend: http({ request: async () => {} }),
    console: console(),
  },
  defaults: {
    to: (event) => {
      if (event.name === "Checkout Started" && event.properties.value >= 100) {
        return ["backend", "console"];
      }

      return ["console"];
    },
  },
});

trace.track("App Opened", undefined, { to: ["backend"] });
```

Without `defaults.to`, an event goes to every destination. A function receives the finished, frozen event and answers names; an empty list drops the event as `not-routed`, which is how you filter one out. An event's own `to` replaces `defaults.to` and the function is not called for it. Routing fails closed: a function that throws or answers something other than a list, or a `to` that is not a list (other than `null`, which counts as absent), drops the event as `not-routed` and sends it nowhere else. A destination that consent closes is left out; when the whole route is closed the event is `dropped: consent`. There is no failover: an event one destination failed is not sent to another.

### Add context in layers

```ts
import { trace } from "src/trace";

trace.context({ screen: "cart", locale: null });

const checkout = trace.scope({ context: { flow: "checkout" } });

checkout.track(
  "Checkout Started",
  { cart: { id: "cart_1" }, value: 49.5, currency: "EUR" },
  { context: { screen: "payment" } },
);
```

Layers combine key by key, later ones winning: `defaults.context`, then `trace.context()`, then the scope, then the call's `context`. A `null` removes a key. The constructor's and `trace.context()`'s layers survive a change of user, because they describe the application. A scope is a `track` bound to one more layer: its context is copied and sanitized when it is created, it holds no identity, does not nest and needs no closing. Context is sanitized when it is set, so a `trace.context()` value that cannot be sanitized changes nothing and records the diagnostic `context refused`. Most adapters put context into the event's properties, under them, where a property of the same name wins.

### Reach the SDK through `destination(name).native`

```ts
import { trace } from "src/trace";

export const getBackendRequest = () => trace.destination("backend").native;
```

`native` is the SDK the adapter was given, typed as you passed it, `null` until the destination is ready and again once it fails or the Trace is disposed. Read it at the moment of use. Calls made on it bypass routing, consent, redaction and receipts, and what you set through it is yours to clear. `trace.destination(name)` for a name you never configured throws `TraceError` `INVALID_CONFIGURATION`; the types refuse it first.

### Flush when the page hides

```ts
import { trace } from "src/trace";

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    trace.flush({ timeout: 1_000 });
  }
});
```

`flush` waits for the work accepted before the call, including an identity update pending at the call, then asks each provider SDK to flush, all within `timeout` (2000 ms by default). It never rejects, cancels nothing and proves nothing about delivery. The result is `{ drained, destinations }`: each destination answers `flushed`, `timeout`, `failed`, `unsupported` (the provider has no flush, but Trace's own work drained) or `not-ready`, and `drained` is `false` only when one answered `timeout` or `not-ready`. In React Native, flush when `AppState` reports `background`.

### Dispose only when the owner goes away

```ts
/// <reference types="vite/client" />
import { trace } from "src/trace";

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    trace.dispose();
  });
}
```

`dispose()` is synchronous and safe to call twice. Events still buffered settle `dropped: disposed`, events in flight settle `indeterminate: disposed` with their signal aborted, each session's `dispose` runs once, new events are dropped as `disposed` and every listener is released. The provider SDKs keep running: Trace never initializes or closes them. A disposed Trace cannot start again. An application that lives as long as the page never disposes; tests, hot module replacement (`import.meta.hot` here is Vite's, typed by the `vite/client` reference a Vite app already has) and per-request server code do.

## Common Mistakes

### HIGH: Polling or copying a value instead of subscribing

Wrong:

```ts
import { trace } from "src/trace";

let backendState = trace.destination("backend").status.get().state;

setInterval(() => {
  backendState = trace.destination("backend").status.get().state;
}, 1_000);
```

Correct:

```ts
import { trace } from "src/trace";

const { status } = trace.destination("backend");

export const isBackendReady = () => status.get().state === "ready";

export const stopWatchingBackend = status.subscribe(() => {
  if (status.get().state === "failed") {
    console.warn("The backend destination did not open");
  }
});
```

A poll misses changes between ticks and runs forever; a copy taken at module load is stale from the first change, and a copy a listener keeps current only repeats what `get()` already answers. Read `get()` at the moment of use, and act on a change inside the listener. The same goes for `const { native } = trace.destination("backend")` at startup: `native` is read when the property is accessed, so the copy stays `null` if the destination was not ready yet. Source: src/types/ObservableValue.ts, docs/native-access.md.

### HIGH: Expecting `subscribe` to pass the value or replay it

`status.subscribe((status) => ...)` does not compile, because an `ObservableValue` listener receives nothing: read `get()` inside it. No `subscribe` calls back with the current value, so code that only initializes in the listener stays empty until the first change. Read `get()`, then subscribe. Source: src/types/ObservableValue.ts.

### HIGH: Awaiting `settled` before the user can move on

`await receipt.settled` waits until every destination answered: `timeout` (5000 ms) bounds each provider call separately, so identity steps ahead of the event add to it, and an event waits up to `buffer.maxAge` (30 000 ms) for a destination that is not open yet. Do not hold navigation or a form on it. Track and move on; await `settled` only where the outcome changes what the user sees, such as an offline banner, or in a test. Source: docs/tracking.md, docs/receipts.md.

### HIGH: A Trace per component, render or call

A `new Trace(...)` inside a component, a hook or a click handler is never started, so its events wait in a buffer and expire, and a started one opens its own sessions over the same SDK. Create one Trace at module scope or in the entry file, start it there, and hand it to the binding's provider. Source: docs/mental-model.md.

### HIGH: Two destinations over one SDK instance

`destinations: { a: posthog({ sdk: posthogJs }), b: posthog({ sdk: posthogJs }) }` sends every event to PostHog twice. Register one SDK instance under one destination name and route with `to` or `defaults.to`. Source: docs/troubleshooting.md#an-event-arrives-twice.

### HIGH: Tracking from inside a listener

A `track` made synchronously from a `trace.events` listener, a diagnostics listener or an adapter's own call is dropped as `reentrant`. Forward on a later task, filter what you forward, and never forward the diagnostics of the events you track. Source: docs/tracking.md#where-to-track.

### MEDIUM: Retrying an `indeterminate` outcome

`indeterminate` (`timeout`, `disposed`, `ambiguous`) means the event may already have arrived. Tracking it again creates duplicates; Trace has no retry, and every destination receives `event.id` as its idempotency key. Source: docs/receipts.md#outcomes-per-destination.

### MEDIUM: Disposing on sign-out or unmount

A disposed Trace never starts again, so disposing it on sign-out or when a root component unmounts silently ends tracking for the rest of the page. Sign out with `trace.user(null)` (identify-users). Source: docs/flush.md#dispose.

### MEDIUM: Reading `ready` as delivery

A destination's `ready` means its session opened locally, not that the network or the provider accepted anything. Delivery evidence is on each `submitted` outcome. Source: docs/flush.md#start.

## Completion

- `trace.status.get().state` is `started`, and every destination's `status.get().state` is `ready`; a `failed` one holds the `TraceError` its adapter threw.
- A tracked event's receipt settles `submitted` for each destination it was routed to, or carries a reason you expected.
- Every subscription made outside a component is released by its owner, and nothing polls a status.
- `dispose()` appears only in tests, hot module replacement and per-request server code.

## References

- Read [receipts and outcomes](references/receipts.md) before branching on a drop reason, an outcome reason, an evidence value or a loss.
