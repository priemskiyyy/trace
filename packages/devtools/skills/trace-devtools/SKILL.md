---
name: trace-devtools
description: "Use when adding an in-page event inspector to an app in development with `@priemskiyyy/trace-devtools`: mounting it in React, Vue, Solid or Svelte, or without a framework, adding it to TanStack Devtools, keeping it out of production builds, finding out why an event did not reach a destination, and reading diagnostics in code. Not for asserting on events in tests (test-tracking)."
metadata:
  purpose: "Teach how to mount the read-only inspector in development only, where it reads the Trace from the binding's provider or takes it directly, and how to use its header, destinations and timeline, or trace.diagnostics, to explain what happened to an event instead of guessing."
  type: core
  library: "@priemskiyyy/trace-devtools"
  library_version: "0.1.0"
sources:
  - src/TraceDevtools.ts
  - src/TraceDevtoolsPanel.ts
  - src/traceDevtoolsPlugin.ts
  - src/react.tsx
  - src/vue.ts
  - src/solid.ts
  - src/svelte.ts
  - priemskiyyy/trace:docs/devtools.md
  - priemskiyyy/trace:docs/troubleshooting.md
requires:
  - "@priemskiyyy/trace#trace-runtime"
---

# Trace devtools

This skill builds on `@priemskiyyy/trace#trace-runtime`; read it first. `@priemskiyyy/trace-devtools` is an in-page inspector, installed as a dev dependency, that shows where each destination stands, what is buffered or in flight, and a searchable timeline of every accepted event and what each destination did with it.

## Rules

- Mount the inspector only behind a condition the bundler removes, such as `import.meta.env.DEV` (Setup).
- Render a framework wrapper inside the binding's `TraceProvider`. Outside one, use the plugin or the class, which take the Trace (mistake "A wrapper outside the provider").
- Explain a missing event from its receipt and the inspector's diagnostics, never from a missing row (pattern "Find out what happened to an event").
- Judge what destinations received from the outcome's losses, never from `[Redacted]` in the inspector (mistake "Reading `[Redacted]` as what destinations received").
- Never make the app depend on the inspector. It only reads `trace.diagnostics` and `trace.events`, and never starts the Trace, opens a destination or tracks anything (pattern "Read diagnostics in code").

## Setup

```tsx
// src/Root.tsx
/// <reference types="vite/client" />
import { TraceDevtools } from "@priemskiyyy/trace-devtools/react";
import { TraceProvider } from "@priemskiyyy/trace-react";
import type { ReactNode } from "react";
import { trace } from "src/trace";

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => (
  <TraceProvider trace={trace}>
    {children}
    {import.meta.env.DEV ? <TraceDevtools /> : null}
  </TraceProvider>
);
```

| Binding | Import                               | Use                                                                                                                      |
| ------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| React   | `@priemskiyyy/trace-devtools/react`  | `<TraceDevtools />` inside `TraceProvider`                                                                               |
| Vue     | `@priemskiyyy/trace-devtools/vue`    | `<TraceDevtools v-if="isDevelopment" />` inside `TraceProvider`                                                          |
| Solid   | `@priemskiyyy/trace-devtools/solid`  | `<TraceDevtools />` inside `TraceProvider`                                                                               |
| Svelte  | `@priemskiyyy/trace-devtools/svelte` | `const devtools = createDevtools()` in the component script, then `<div {@attach devtools}></div>`; Svelte 5.29 or newer |

- Each wrapper reads the Trace from the binding's provider, so it needs that binding's `Register` augmentation and a provider above it.
- A wrapper removes the inspector when it unmounts.
- On the server, the React and Vue wrappers render an empty host element, the Solid wrapper renders nothing, and a Svelte attachment never runs.
- Wrap it in a condition the bundler removes. In Vite that is `import.meta.env.DEV`, typed by the `vite/client` reference a Vite app already has; elsewhere it is `process.env.NODE_ENV !== "production"`.

## Core Patterns

### Mount without a framework binding

Use the class when the app has no binding, or when the inspector must live outside a provider.

```ts
/// <reference types="vite/client" />
import { TraceDevtools } from "@priemskiyyy/trace-devtools";
import { trace } from "src/trace";

if (import.meta.env.DEV) {
  const devtools = new TraceDevtools({ trace, maxEvents: 500 });

  devtools.mount(document.body.appendChild(document.createElement("div")));
}
```

| Option          | Default  | Meaning                                                                 |
| --------------- | -------- | ----------------------------------------------------------------------- |
| `trace`         | required | The Trace to inspect; a wrapper reads it from the provider instead      |
| `initialIsOpen` | `false`  | Opens the panel on the first visit; later visits restore the last state |
| `maxEvents`     | `200`    | Rows kept in memory, clamped to 1 to 1000                               |

- The host must be an element that can hold a shadow root, such as a `div`.
- The class also has `unmount()`, `setTrace(trace)` and `setMaxEvents(count)`.
- Mounting twice throws `TraceError` `INVALID_CONFIGURATION`. Unmounting twice does nothing, and the recorded rows survive an unmount.
- To place the inspector in a page of your own, mount a `TraceDevtoolsPanel` with `mount(element, { theme })`, or render the React `TraceDevtoolsPanel` component.

### Add it to TanStack Devtools

Use the plugin when the app already renders TanStack Devtools.

```tsx
/// <reference types="vite/client" />
import { traceDevtoolsPlugin } from "@priemskiyyy/trace-devtools/react";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { trace } from "src/trace";

export const Devtools = () =>
  import.meta.env.DEV ? (
    <TanStackDevtools plugins={[traceDevtoolsPlugin({ trace })]} />
  ) : null;
```

- The plugin renders the same inspector in a TanStack pane, following its theme, without the launcher, dock or resize handle.
- The shell is often rendered outside `TraceProvider`, so the plugin takes the Trace itself, and `maxEvents`. Spread it with `defaultOpen: true` to open the Trace tab first.
- Without React, pass `traceDevtoolsPlugin({ trace })` from `@priemskiyyy/trace-devtools` to `TanStackDevtoolsCore`.
- Closing the tab stops recording, and reopening it shows the rows it kept.

### Find out what happened to an event

Use the inspector and the receipt when an event did not reach a destination, or reached it changed.

```ts
import { trace } from "src/trace";

const receipt = trace.track("Search Performed", { query: "shoes" });

console.log(await receipt.settled);
```

| Inspector area          | What it shows                                                                                                                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header                  | The Trace's state: `idle`, `started` or `disposed`. The identity generation, the user id or `anonymous`, pending receipts and each consent decision. `idle` means nobody called `trace.start()`.      |
| Destination             | Its adapter, status, buffered and in-flight counts. A `failed` one did not open, so its events wait and expire. Selecting one narrows the timeline to it.                                             |
| `event dropped` row     | An event dropped at acceptance, with its reason.                                                                                                                                                      |
| Event detail            | Each destination the event was routed to, the outcome as it lands, its losses, identity and context.                                                                                                  |
| Red dot and Errors chip | The count of failures, `buffer overflow`, and refused users, traits, groups or context. Consent drops and documented unsupported identity steps show under their own kind, because they are expected. |

- A missing row proves nothing by itself. Recording may have been paused, the inspector unmounted, or the row aged out past `maxEvents`.
- The receipt is the record. `receipt.settled` resolves to the drop reason, or to each destination's outcome.
- An `event dropped` row gives one of these reasons:
  - `invalid`
  - `consent`
  - `not-routed`
  - `reentrant`

### Read diagnostics in code

Use the diagnostics when there is no panel, such as in a test or a log.

```ts
import { trace } from "src/trace";

const snapshot = trace.diagnostics.get();

console.log(snapshot.status.state, snapshot.destinations);

export const stopLogging = trace.diagnostics.events.subscribe((diagnostic) => {
  console.log(diagnostic.type, diagnostic.destination);
});
```

- Diagnostics carry ids, reasons, counts and the paths of what was lost, never values, so they are safe to log in tests and development.

## Common Mistakes

### HIGH: Shipping the inspector to production

Wrong:

```tsx
import { TraceDevtools } from "@priemskiyyy/trace-devtools/react";
import { TraceProvider } from "@priemskiyyy/trace-react";
import type { ReactNode } from "react";
import { trace } from "src/trace";

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => (
  <TraceProvider trace={trace}>
    {children}
    <TraceDevtools />
  </TraceProvider>
);
```

Correct:

```tsx
/// <reference types="vite/client" />
import { TraceDevtools } from "@priemskiyyy/trace-devtools/react";
import { TraceProvider } from "@priemskiyyy/trace-react";
import type { ReactNode } from "react";
import { trace } from "src/trace";

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => (
  <TraceProvider trace={trace}>
    {children}
    {import.meta.env.DEV ? <TraceDevtools /> : null}
  </TraceProvider>
);
```

Rendered unconditionally, or behind a runtime flag the bundler cannot remove, the inspector puts the panel in front of users and the package in the bundle. Mount the class inside `if (import.meta.env.DEV)` the same way. Source: docs/devtools.md.

### HIGH: A wrapper outside the provider

Wrong:

```tsx
/// <reference types="vite/client" />
import { TraceDevtools } from "@priemskiyyy/trace-devtools/react";
import { TraceProvider } from "@priemskiyyy/trace-react";
import type { ReactNode } from "react";
import { trace } from "src/trace";

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => (
  <>
    {import.meta.env.DEV ? <TraceDevtools /> : null}
    <TraceProvider trace={trace}>{children}</TraceProvider>
  </>
);
```

Correct:

```tsx
/// <reference types="vite/client" />
import { traceDevtoolsPlugin } from "@priemskiyyy/trace-devtools/react";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { trace } from "src/trace";

export const Devtools = () =>
  import.meta.env.DEV ? (
    <TanStackDevtools plugins={[traceDevtoolsPlugin({ trace })]} />
  ) : null;
```

The wrapper reads the Trace from the provider, so above `TraceProvider`, or in a tree without one, it throws `TraceError` `INVALID_CONFIGURATION`. Render it inside the provider as in Setup, or, where it must stay outside, use `traceDevtoolsPlugin({ trace })` or the class, which take the Trace. Source: src/react.tsx.

### HIGH: Reading `[Redacted]` as what destinations received

Wrong:

```ts
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: { console: console() },
  privacy: { redact: (key) => key === "iban" },
});
```

Correct:

```ts
import { isSensitiveKey, Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: { console: console() },
  privacy: { redact: (key) => isSensitiveKey(key) || key === "iban" },
});
```

With **Show values** on, the inspector masks every key `isSensitiveKey` names as `[Redacted]` for display, but destinations receive whatever `privacy.redact` leaves. The default predicate removes such a key and reports a `redacted` loss. A custom `redact` like the one in Wrong lets it through, so an `apiToken` property reaches every destination while the inspector still masks it. Assert and reason from the outcome's losses. Source: docs/devtools.md#privacy.

### MEDIUM: Calling `createDevtools()` inside the attachment or a handler

The Svelte `createDevtools()` reads the provider's context, which exists only while the component script runs. Call it at the top of the script and attach the result. Source: src/svelte.ts.

### MEDIUM: Mounting the class twice

A second `mount` throws `INVALID_CONFIGURATION`. Keep one instance, `unmount()` it, and `mount` again; use `setTrace` to inspect another Trace. Source: src/TraceDevtools.ts.

## Completion

- In development, the launcher appears, inside the provider or through the plugin. If a wrapper throws `INVALID_CONFIGURATION`, move it inside `TraceProvider` or switch to the plugin (mistake "A wrapper outside the provider").
- In a production build, no launcher appears. If it does, put the mount behind `import.meta.env.DEV` or another condition the bundler removes (mistake "Shipping the inspector to production").
- The header reads `started`, each destination reads `ready`, and every tracked event shows an outcome per destination. If the header reads `idle`, call `trace.start()` at the app entry. If it reads `disposed`, find the `dispose()` call that ended it (trace-runtime). If a destination reads `failed`, it did not open, so check its adapter's configuration.
- With the inspector removed, the app still tracks and its receipts settle the same way. If anything breaks, move that code off the inspector and onto `trace.diagnostics`.
