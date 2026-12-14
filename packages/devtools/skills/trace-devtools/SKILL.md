---
name: trace-devtools
description: "Use when adding the Trace (@priemskiyyy/trace) inspector to an application with @priemskiyyy/trace-devtools: the React, Vue and Solid TraceDevtools components and the Svelte createDevtools attachment inside the binding's TraceProvider, the TraceDevtools class for other setups, traceDevtoolsPlugin for TanStack Devtools, TraceDevtoolsPanel, initialIsOpen and maxEvents, keeping it out of production builds, reading the header, destinations and timeline to find a missing event, Show values with sensitive keys masked, and reading trace.diagnostics without the panel."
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

This skill builds on `@priemskiyyy/trace#trace-runtime`; read it first. `@priemskiyyy/trace-devtools` is an in-page inspector: where each destination stands, what is buffered or in flight, and a searchable timeline of every accepted event and what each destination did with it. It only reads `trace.diagnostics` and `trace.events`: it never starts the Trace, opens a destination or tracks anything. Install it as a dev dependency.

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

Each wrapper reads the Trace from the binding's provider, so it needs that binding's `Register` augmentation and a provider above it, and removes the inspector when it unmounts. On the server the React and Vue wrappers render an empty host element, the Solid wrapper renders nothing, and a Svelte attachment never runs. Wrap it in a condition the bundler removes: `import.meta.env.DEV` in Vite, typed by the `vite/client` reference a Vite app already has, or `process.env.NODE_ENV !== "production"` elsewhere.

## Core Patterns

### Mount without a framework binding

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

The host must be an element that can hold a shadow root, such as a `div`. The class also has `unmount()`, `setTrace(trace)` and `setMaxEvents(count)`. Mounting twice throws `TraceError` `INVALID_CONFIGURATION`; unmounting twice does nothing, and the recorded rows survive an unmount.

### Add it to TanStack Devtools

```tsx
import { traceDevtoolsPlugin } from "@priemskiyyy/trace-devtools/react";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { trace } from "src/trace";

export const Devtools = () => (
  <TanStackDevtools plugins={[traceDevtoolsPlugin({ trace })]} />
);
```

The plugin renders the same inspector in a TanStack pane, following its theme, without the launcher, dock or resize handle. The shell is often rendered outside `TraceProvider`, so the plugin takes the Trace itself, and `maxEvents`. Without React, pass `traceDevtoolsPlugin({ trace })` from `@priemskiyyy/trace-devtools` to `TanStackDevtoolsCore`. Spread it with `defaultOpen: true` to open the Trace tab first. Closing the tab stops recording; reopening it shows the rows it kept. To place the inspector in a page of your own, mount `TraceDevtoolsPanel`, `mount(element, { theme })`, or the React `TraceDevtoolsPanel` component.

### Read what happened to an event

- The header shows whether the Trace is `idle`, `started` or `disposed`, the identity generation, the user id or `anonymous`, pending receipts and each consent decision. `idle` means nobody called `trace.start()`.
- Each destination shows its adapter, status, buffered and in-flight counts; a `failed` one did not open, so its events wait and expire. Selecting one narrows the timeline to it.
- An event dropped at acceptance shows as an `event dropped` diagnostic with its reason (`invalid`, `consent`, `not-routed`, `reentrant`). A missing row proves nothing by itself: recording may have been paused or the inspector unmounted, or the row aged out past `maxEvents`; the receipt is the record.
- An event's detail shows each destination it was routed to, the outcome as it lands, its losses, identity and context.
- The launcher's red dot and the Errors chip count failures, `buffer overflow` and refused users, traits, groups or context; consent drops and documented unsupported identity steps show under their own kind, because they are expected.

### Read diagnostics in code

```ts
import { trace } from "src/trace";

const snapshot = trace.diagnostics.get();

console.log(snapshot.status.state, snapshot.destinations);

export const stopLogging = trace.diagnostics.events.subscribe((diagnostic) => {
  console.log(diagnostic.type, diagnostic.destination);
});
```

Diagnostics carry ids, reasons, counts and the paths of what was lost, never values, so they are safe to log in tests and development.

## Common Mistakes

### HIGH: Shipping the inspector to production

Wrong: `<TraceDevtools />` rendered unconditionally, or behind a runtime flag the bundler cannot remove. It puts the panel in front of users and the package in the bundle. Correct: `{import.meta.env.DEV ? <TraceDevtools /> : null}`, or the class mounted inside `if (import.meta.env.DEV)`. Source: docs/devtools.md.

### HIGH: A wrapper outside the provider

`<TraceDevtools />` rendered above `TraceProvider`, or in a tree without one, throws `TraceError` `INVALID_CONFIGURATION`, because it reads the Trace from the provider. Render it inside the provider, or use `traceDevtoolsPlugin({ trace })` or the class, which take the Trace. Source: src/react.tsx.

### HIGH: Reading `[Redacted]` as what destinations received

With **Show values** on, the inspector masks every key `isSensitiveKey` names as `[Redacted]` for display. Destinations receive whatever `privacy.redact` leaves: with the default predicate such a key is removed and reported as a `redacted` loss, but a custom `redact` may let it through while the inspector still masks it. Assert and reason from the outcome's losses. Source: docs/devtools.md#privacy.

### MEDIUM: Calling `createDevtools()` inside the attachment or a handler

The Svelte `createDevtools()` reads the provider's context, which exists only while the component script runs. Call it at the top of the script and attach the result. Source: src/svelte.ts.

### MEDIUM: Mounting the class twice

A second `mount` throws `INVALID_CONFIGURATION`. Keep one instance, `unmount()` it, and `mount` again; use `setTrace` to inspect another Trace. Source: src/TraceDevtools.ts.

## Completion

- The inspector appears in development, inside the provider or through the plugin, and is absent from production builds.
- Its header reads `started`, each destination `ready`, and every tracked event shows an outcome per destination.
- Nothing depends on the inspector being mounted.
