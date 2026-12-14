---
name: trace-runtime
description: "Use when creating, starting or disposing an app's Trace with `@priemskiyyy/trace`, tracking from handlers, retrying a destination that failed to open, reading receipts, watching a status outside components without polling, routing events per destination, layering context, reaching the provider SDK, or flushing when the page hides. Not for declaring events (declare-events), users and groups (identify-users), consent purposes (gate-consent) or per-request server tracking (track-on-server)."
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

## Rules

- Create one Trace at module scope and call `start()` in the app entry. Never create one per component, render or call (see Setup).
- Track from event handlers and router listeners, never while rendering. Ignore the receipt unless its outcome changes what the user sees (see Track in handlers and read the receipt only when it matters).
- Outside components, read a status with `get()` and react to a change with `subscribe`. Never poll it or copy it (see Observe a status through a subscription).
- When a destination failed to open, initialize its SDK and call `start()` again (see Start again after a destination failed to open).
- Register each SDK instance under one destination, and choose destinations with `defaults.to` or a call's `to` (see [routing and context](references/routing-and-context.md)).
- Flush when the page hides. Dispose only in tests, hot module replacement and per-request server code (see Dispose only when the owner goes away).

## Setup

One Trace per browser or mobile application holds named destinations, one adapter each. `track` builds an event once: it validates, sanitizes and freezes it, then hands the same object to every destination it is routed to. Each destination has its own buffer, identity steps and deadline, so one slow or failing provider never affects another. The application creates, starts and disposes the Trace. Components, routers, the devtools and your own observers only read it.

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

- The application initializes each provider SDK and passes it in. Trace never initializes, configures or closes one, and no adapter imports its SDK. PostHog starts opted out here because consent gates it (gate-consent).
- Constructing opens nothing, starts no timer and registers no listener. So the module is safe to import at module scope, in a test and during a server render.
- `start()` in the app entry opens every destination. An event tracked before then waits in its destination's buffer.
- The constructor throws `TraceError` `INVALID_CONFIGURATION` for options that cannot work, and the message names the option. Nothing else in the runtime throws into your code, except `destination(name)` for a name you never configured.

Read [Trace options](references/options.md) when you set an option other than the registry, the destinations and consent, or need a default such as the buffer size or the timeout.

## Core Patterns

### Start again after a destination failed to open

Use it when a provider SDK is initialized after `start()` already ran.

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

- `start()` never throws. A destination whose SDK is not initialized fails its start with `TraceError` `NOT_INITIALIZED`.
- A start fails with `UNSUPPORTED` when the SDK is configured in a way the adapter cannot honor. It never fails because of the network.
- Calling `start()` again retries only the failed destinations. The events that waited are delivered while they are still in the buffer: 100 events for up to 30 seconds by default.
- After that, a waiting event settles `dropped: buffer-expired`, or `skipped: start-failed` when its destination's start failed and it never opened. `start()` after `dispose()` does nothing.

### Track in handlers and read the receipt only when it matters

Use it for every event: track from an event handler or a router listener, and read the receipt only when its outcome changes what the user sees.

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

| Option of `track` | Effect                                                  |
| ----------------- | ------------------------------------------------------- |
| `to`              | Exactly these destinations, replacing `defaults.to`     |
| `context`         | The last context layer                                  |
| `timestamp`       | Epoch milliseconds, for an event tracked after the fact |

| Receipt state | Meaning                                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------- |
| `dropped`     | The event reached no destination, and `reason` says why. Decided before `track` returns                           |
| `pending`     | Handed to its destinations. `outcomes` holds `null` for each destination still working                            |
| `settled`     | Every destination it was handed to has an outcome: `submitted`, `dropped`, `skipped`, `failed` or `indeterminate` |

- `track(name, properties, options)` is synchronous and never throws. It answers a receipt at once, and most code ignores it.
- The receipt's `id` is the event's id, the idempotency key every destination receives. Its `status` is an observable. Its `settled` is a promise that never rejects.
- Never track while rendering: a render can run more than once, and each run would send the event again.
- A destination that consent had closed when the event was accepted has no slot in `outcomes`. Read [receipts and outcomes](references/receipts.md) before branching on a reason, an evidence value or a loss.

### Observe a status through a subscription

Use it outside components. In components, the framework binding (react-tracking, vue-tracking, solid-tracking, svelte-tracking) subscribes for you through its hooks.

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

| Observable                       | `subscribe(listener)` calls back with | Use it for                                         |
| -------------------------------- | ------------------------------------- | -------------------------------------------------- |
| `trace.status`                   | Nothing: read `get()`                 | `idle`, `started` or `disposed`                    |
| `trace.consent`                  | Nothing: read `get()`                 | The decision for each purpose                      |
| `trace.destination(name).status` | Nothing: read `get()`                 | `idle`, `ready`, `failed` with `error`, `disposed` |
| `receipt.status`                 | Nothing: read `get()`                 | Each outcome as it lands                           |
| `trace.diagnostics`              | Nothing: read `get()`                 | A frozen snapshot of counts and states             |
| `trace.diagnostics.events`       | Each diagnostic event                 | A timeline that carries no values                  |
| `trace.events`                   | Each accepted event, frozen           | Forwarding events to your own observer             |

- Every `subscribe` returns its unsubscribe function. It never calls back at once and never replays, so read `get()` first when the current value matters.
- Subscribing opens nothing, starts no timer and tracks nothing. After `dispose()`, every listener is released and a new `subscribe` does nothing.
- Statuses are interned objects that compare by identity. A listener that throws is isolated from the others.
- `trace.events` delivers every accepted event after acceptance and before any destination receives it, sanitized and with its identity, context and time. An event dropped at acceptance never reaches it.

### Flush when the page hides

Use it when the page is being hidden, the last event a mobile browser reliably fires.

```ts
import { trace } from "src/trace";

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    trace.flush({ timeout: 1_000 });
  }
});
```

| Answer for a destination | Meaning                                                        |
| ------------------------ | -------------------------------------------------------------- |
| `flushed`                | The provider's own flush completed                             |
| `timeout`                | Time ran out first                                             |
| `failed`                 | The provider's flush threw, rejected or reported a failure     |
| `unsupported`            | The provider has no flush, but Trace's own work for it drained |
| `not-ready`              | The destination is not open, so there was nothing to flush     |

- `flush` waits for the work accepted before the call, including an identity update pending at the call. Then it asks each provider SDK to flush, all within `timeout`, 2000 ms by default.
- It never rejects, cancels nothing and proves nothing about delivery.
- It resolves with `{ drained, destinations }`, one answer per destination. `drained` is false only when a destination answered `timeout` or `not-ready`.
- In React Native, flush when `AppState` reports `background`.

### Dispose only when the owner goes away

Use it only when whatever owns the Trace ends: a test, a hot module replacement or a server request.

```ts
/// <reference types="vite/client" />
import { trace } from "src/trace";

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    trace.dispose();
  });
}
```

- `dispose()` is synchronous and safe to call twice. Events still buffered settle `dropped: disposed`. Events in flight settle `indeterminate: disposed`, with their signal aborted.
- Each session's `dispose` runs once, new events are dropped as `disposed` and every listener is released. The provider SDKs keep running, because Trace never initializes or closes them.
- A disposed Trace cannot start again. An application that lives as long as the page never disposes. Tests, hot module replacement and per-request server code do.
- `import.meta.hot` here is Vite's, typed by the `vite/client` reference a Vite app already has.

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

A poll misses changes between ticks and runs forever, and a copy taken at module load is stale from the first change. A copy a listener keeps current only repeats what `get()` already answers, so read `get()` at the moment of use and act on a change inside the listener. Source: src/types/ObservableValue.ts.

### HIGH: Expecting `subscribe` to pass the value or replay it

Wrong:

```ts
import { trace } from "src/trace";

const { status } = trace.destination("backend");

export const watchBackend = (label: HTMLElement) =>
  status.subscribe(() => {
    label.textContent = status.get().state;
  });
```

Correct:

```ts
import { trace } from "src/trace";

const { status } = trace.destination("backend");

export const watchBackend = (label: HTMLElement) => {
  const showState = () => {
    label.textContent = status.get().state;
  };

  showState();

  return status.subscribe(showState);
};
```

No `subscribe` calls back with the current value, so code that only initializes in the listener stays empty until the first change. A listener also receives nothing, so `status.subscribe((value) => console.log(value))` does not compile: read `get()`, then subscribe. Source: src/types/ObservableValue.ts.

### HIGH: Awaiting `settled` before the user can move on

Wrong:

```ts
import { trace } from "src/trace";

export const handleSearchSubmit = async (
  query: string,
  showResults: (query: string) => void,
) => {
  await trace.track("Search Performed", { query }).settled;
  showResults(query);
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleSearchSubmit = (
  query: string,
  showResults: (query: string) => void,
) => {
  trace.track("Search Performed", { query });
  showResults(query);
};
```

`settled` waits until every destination answered. `timeout` (5000 ms) bounds each provider call separately, so identity steps ahead of the event add to it, and an event waits up to `buffer.maxAge` (30 000 ms) for a destination that is not open yet. Await `settled` only where the outcome changes what the user sees, such as an offline banner, or in a test. Source: docs/tracking.md, docs/receipts.md.

### HIGH: A Trace per component, render or call

Wrong:

```ts
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { events } from "src/events";

export const handleSearchSubmit = (query: string) => {
  const trace = new Trace({ events, destinations: { console: console() } });

  trace.track("Search Performed", { query });
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleSearchSubmit = (query: string) => {
  trace.track("Search Performed", { query });
};
```

A Trace created inside a component, a hook or a click handler is never started, so its events wait in a buffer and expire, and a started one opens its own sessions over the same SDK. Create one Trace at module scope or in the app entry, start it there and hand it to the binding's provider. Source: docs/mental-model.md.

### HIGH: Two destinations over one SDK instance

Wrong:

```ts
import { Trace } from "@priemskiyyy/trace";
import { posthog } from "@priemskiyyy/trace-posthog";
import posthogJs from "posthog-js";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: {
    product: posthog({ sdk: posthogJs }),
    research: posthog({ sdk: posthogJs }),
  },
});
```

Correct:

```ts
import { Trace } from "@priemskiyyy/trace";
import { posthog } from "@priemskiyyy/trace-posthog";
import posthogJs from "posthog-js";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: { research: posthog({ sdk: posthogJs }) },
});
```

Every event reaches PostHog twice, once through each destination. Register one SDK instance under one destination name, and route with `to` or `defaults.to`. Source: docs/troubleshooting.md#an-event-arrives-twice.

### HIGH: Tracking from inside a listener

Wrong:

```ts
import { event, Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";

const trace = new Trace({
  events: { "Destination Failed": event() },
  destinations: { console: console() },
});

export const stopForwardingFailures = trace.diagnostics.events.subscribe(
  (diagnostic) => {
    if (diagnostic.type === "destination failed") {
      trace.track("Destination Failed");
    }
  },
);
```

Correct:

```ts
import { event, Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";

const trace = new Trace({
  events: { "Destination Failed": event() },
  destinations: { console: console() },
});

export const stopForwardingFailures = trace.diagnostics.events.subscribe(
  (diagnostic) => {
    if (diagnostic.type === "destination failed") {
      setTimeout(() => {
        trace.track("Destination Failed");
      }, 0);
    }
  },
);
```

A `track` made synchronously from a `trace.events` listener, a diagnostics listener or an adapter's own call is dropped as `reentrant`. Forward on a later task, filter what you forward, and never forward the diagnostics of the events you track. Source: docs/tracking.md#where-to-track.

### MEDIUM: Retrying an `indeterminate` outcome

An `indeterminate` outcome means the event may already have arrived. Its reason is one of `timeout`, `disposed` and `ambiguous`. Tracking it again creates duplicates. Trace has no retry, and every destination receives `event.id` as its idempotency key. Source: docs/receipts.md#outcomes-per-destination.

### MEDIUM: Disposing on sign-out or unmount

A disposed Trace never starts again. Disposing it on sign-out, or when a root component unmounts, silently ends tracking for the rest of the page. Sign out with `trace.user(null)` (identify-users). Source: docs/flush.md#dispose.

### MEDIUM: Reading `ready` as delivery

A destination's `ready` means its session opened locally, not that the network or the provider accepted anything. Delivery evidence is on each `submitted` outcome. Source: docs/flush.md#start.

## Completion

- After the app entry runs, `trace.status.get().state` is `started`. If it is `idle`, call `trace.start()` in the app entry. If it is `disposed`, find the `dispose()` call that ended it, as the last item says.
- Every destination's `status.get().state` is `ready`. An `idle` or `disposed` one follows the Trace's own state, so fix that first. A `failed` one holds what its adapter's `open` threw, and `start()` retries it once you fix the cause:
  - `TraceError` `NOT_INITIALIZED`: initialize its SDK first.
  - `UNSUPPORTED`: change the SDK setting the error's message names.
  - `INVALID_ANSWER` or any other error: the adapter is at fault, so fix it (write-adapter) or report it to its author.
- A test event's `settled` resolves with a `submitted` outcome for each destination it was routed to, or with a reason you expected. For any other reason, read [receipts and outcomes](references/receipts.md) and fix its cause.
- `grep -rn "new Trace(" src` finds one module outside every component. Move any other construction into it.
- `grep -rn "setInterval" src` finds no poll of a status, and every subscription made outside a component is released by its owner. Replace a poll or a copy with the pattern in Observe a status through a subscription.
- `grep -rn "dispose()" src` finds calls only in tests, hot module replacement and per-request server code. Remove any other call, and sign out with `trace.user(null)` instead.

## References

- Read [routing and context](references/routing-and-context.md) when some destinations should not receive every event, or when many events should carry the same values, such as the screen or the flow.
- Read [native provider access](references/native.md) when you call the provider SDK for what an adapter does not wrap, such as feature flags or reading a client id.
- Read [Trace options](references/options.md) when you set an option other than the registry, the destinations and consent, or need a default.
- Read [receipts and outcomes](references/receipts.md) before branching on a drop reason, an outcome reason, an evidence value or a loss.
