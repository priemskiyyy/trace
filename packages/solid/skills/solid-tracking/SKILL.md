---
name: solid-tracking
description: "Use when tracking analytics events with Trace in Solid or SolidStart (@priemskiyyy/trace-solid): TraceProvider, the Register augmentation that types every primitive, useTrace returning an accessor so calls are trace().track, useTraceStatus, useDestinationStatus with a string or accessor, useConsent and its onChange callback, reading accessors inside JSX, createMemo or createEffect instead of once in the component body, a consent banner, and why the primitives read idle and unknown until the component mounts. Not for creating, starting or configuring the Trace itself (trace-runtime)."
metadata:
  purpose: "Teach the Solid binding: the Trace is created and started outside Solid, the provider only publishes it, components track through trace() in handlers, and the primitives are accessors that subscribe once mounted, read in tracked scopes rather than copied in a component body that runs once."
  type: framework
  library: "@priemskiyyy/trace-solid"
  library_version: "0.1.0"
  framework: solid
sources:
  - src/index.ts
  - src/context/TraceProvider.ts
  - src/primitives/useTrace.ts
  - src/primitives/useConsent.ts
  - src/primitives/useDestinationStatus.ts
  - priemskiyyy/trace:docs/solid.md
  - priemskiyyy/trace:docs/server-rendering.md
requires:
  - "@priemskiyyy/trace#trace-runtime"
  - "@priemskiyyy/trace#gate-consent"
---

# Trace in Solid

This skill builds on `@priemskiyyy/trace#trace-runtime` and `@priemskiyyy/trace#gate-consent`; read them first. `@priemskiyyy/trace-solid` is a provider, `useTrace` and three primitives that observe the Trace's status, one destination's status and consent, for Solid 1.9 or newer. It never starts, disposes or tracks anything. The examples carry a `/** @jsxImportSource solid-js */` pragma so they stand alone; a project sets `"jsxImportSource": "solid-js"` in its tsconfig instead.

## Setup

```ts
// src/trace.ts
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: { console: console() },
  consent: { console: ["analytics"] },
});

declare module "@priemskiyyy/trace-solid" {
  interface Register {
    trace: typeof trace;
  }
}
```

```ts
// src/main.ts
import { trace } from "src/trace";

trace.start();
```

```tsx
/** @jsxImportSource solid-js */
import { TraceProvider } from "@priemskiyyy/trace-solid";
import type { JSX } from "solid-js";
import { trace } from "src/trace";

type RootProps = { children: JSX.Element };

export const Root = (props: RootProps) => (
  <TraceProvider trace={trace}>{props.children}</TraceProvider>
);
```

The `Register` augmentation types every primitive with this Trace: its event names and properties, destination names and purposes. Without it, the provider takes only an untyped Trace and refuses one that declares its events. Mounting the provider opens nothing and unmounting it disposes nothing. Start the Trace from code that runs only in the browser: the entry of a client-rendered app, or `entry-client.tsx` in SolidStart.

## Core Patterns

### Track in handlers through `trace()`

```tsx
/** @jsxImportSource solid-js */
import { useTrace } from "@priemskiyyy/trace-solid";

type CheckoutButtonProps = { cart: { id: string; total: number } };

export const CheckoutButton = (props: CheckoutButtonProps) => {
  const trace = useTrace();

  const handleCheckoutClick = () => {
    trace().track("Checkout Started", {
      cart: { id: props.cart.id },
      value: props.cart.total,
      currency: "EUR",
    });
  };

  return <button onClick={handleCheckoutClick}>Check out</button>;
};
```

`useTrace()` returns an accessor of the nearest provider's Trace; call it while the component is created. It throws `TraceError` `INVALID_CONFIGURATION` outside a provider. No primitive tracks on mount.

### Read status and consent as accessors

```tsx
/** @jsxImportSource solid-js */
import { useConsent, useTrace } from "@priemskiyyy/trace-solid";
import { Show } from "solid-js";

export const ConsentBanner = () => {
  const trace = useTrace();
  const consent = useConsent();

  const handleAcceptClick = () => {
    trace().consent.set({ analytics: "granted" });
    localStorage.setItem("consent.analytics", "granted");
  };

  const handleDeclineClick = () => {
    trace().consent.set({ analytics: "denied" });
    localStorage.setItem("consent.analytics", "denied");
  };

  return (
    <Show when={consent().analytics === "unknown"}>
      <p>
        May we measure how the shop is used?
        <button onClick={handleAcceptClick}>Accept</button>
        <button onClick={handleDeclineClick}>Decline</button>
      </p>
    </Show>
  );
};
```

| Primitive                    | Accessor value                                        |
| ---------------------------- | ----------------------------------------------------- |
| `useTraceStatus()`           | `{ state: "idle" \| "started" \| "disposed" }`        |
| `useDestinationStatus(name)` | `idle`, `ready`, `failed` with `error`, or `disposed` |
| `useConsent()`               | the decision for each purpose                         |

Each accessor returns the Trace's own objects and subscribes in `onMount`. On the server, and in the client until the component mounts, statuses read `idle` and every purpose `unknown`: Solid keeps server markup as it is while hydrating, so a different first value would stay on screen. Read accessors in JSX or a derived function, where Solid tracks them. React to a change in the primitive's callback, not in a `createEffect` that reads the accessor: that effect acts on the placeholder first, and once per mounted component.

### Derive values and follow a changing destination

```tsx
/** @jsxImportSource solid-js */
import type { RegisteredDestinationName } from "@priemskiyyy/trace-solid";
import { useDestinationStatus } from "@priemskiyyy/trace-solid";

type DestinationBadgeProps = { name: RegisteredDestinationName };

export const DestinationBadge = (props: DestinationBadgeProps) => {
  const status = useDestinationStatus(
    () => props.name,
    (next) => {
      if (next.state === "failed") {
        console.warn("The destination did not open", next.error);
      }
    },
  );
  const isReady = () => status().state === "ready";

  return <span>{isReady() ? "ready" : status().state}</span>;
};
```

The name may be a string or an accessor; an accessor is followed when it changes, and one that recomputes to the same destination keeps its listeners. A name the Trace was not built with is a type error, and throws `INVALID_CONFIGURATION` while the component is created. Every primitive has two forms, and one call can use both, as here:

- `const status = useDestinationStatus(name)` returns an accessor of the value.
- `useDestinationStatus(name, onChange)` calls `onChange` with each later value.
- `const status = useDestinationStatus(name, onChange)` does both.

The callback runs for each change after the component mounts, never for the value read when the component was created, so read the accessor for the current state. At the mount it catches up once if the value changed after the component was created; the placeholder never counts as a change. When a followed name switches to another destination, the listener moves without a catch-up call. It receives the value current when it runs, so it can skip an intermediate value but never the latest. It may return a promise; a throw or a rejection is reported as an uncaught error and never disturbs the accessor or other listeners. Use it for a reaction that belongs to this component; a reaction for the whole app subscribes once at the app entry (trace-runtime).

## Common Mistakes

### HIGH: Reading an accessor once in the component body

Wrong:

```tsx
/** @jsxImportSource solid-js */
import { useConsent } from "@priemskiyyy/trace-solid";

export const ConsentState = () => {
  const analytics = useConsent()().analytics;

  return <span>{analytics}</span>;
};
```

Correct:

```tsx
/** @jsxImportSource solid-js */
import { useConsent } from "@priemskiyyy/trace-solid";

export const ConsentState = () => {
  const consent = useConsent();

  return <span>{consent().analytics}</span>;
};
```

A Solid component body runs once, before the mount, so the copy is `unknown` or `idle` forever. Keep the accessor and call it in JSX or a derived function. Source: src/primitives/useConsent.ts.

### HIGH: Watching the accessor with `createEffect`

Wrong:

```tsx
/** @jsxImportSource solid-js */
import { useDestinationStatus } from "@priemskiyyy/trace-solid";
import { createEffect } from "solid-js";

export const DestinationState = () => {
  const status = useDestinationStatus("console");

  createEffect(() => {
    const current = status();

    if (current.state === "failed") {
      console.warn("The destination did not open", current.error);
    }
  });

  return <span>{status().state}</span>;
};
```

Correct:

```tsx
/** @jsxImportSource solid-js */
import { useDestinationStatus } from "@priemskiyyy/trace-solid";

export const DestinationState = () => {
  const status = useDestinationStatus("console", (next) => {
    if (next.state === "failed") {
      console.warn("The destination did not open", next.error);
    }
  });

  return <span>{status().state}</span>;
};
```

The effect runs at the mount for a value that did not change, runs once per mounted component, and stops when that component unmounts. A reaction for the whole app subscribes once at the app entry instead, and identifying the user stays in the auth library's own listener. Source: src/primitives/internal/useObservableValue.ts.

### HIGH: Calling `track` on the accessor

`useTrace().track(...)` does not compile: `useTrace()` returns an accessor. Call `trace().track(...)` inside the handler. Source: src/primitives/useTrace.ts.

### HIGH: Creating or disposing the Trace in a component

`new Trace(...)` in a component, or `trace.dispose()` in `onCleanup`, builds a Trace per mount or ends tracking for good when a root remounts during a hot update. Create it in a module and start it from client code. Source: docs/solid.md#traceprovider.

### HIGH: No `Register` augmentation

Without `declare module "@priemskiyyy/trace-solid" { interface Register { trace: typeof trace } }`, the provider refuses the typed Trace and `trace().track` loses event names and properties. Source: src/types/Register.ts.

### MEDIUM: Passing `props.name` instead of an accessor

`useDestinationStatus(props.name)` reads the name once. Pass `() => props.name` so the primitive follows it. Source: src/primitives/useDestinationStatus.ts.

## Completion

- One Trace is created in a module, registered through `Register`, and started from client-only code.
- Components track through `trace().track` in handlers, read every primitive's accessor in JSX or a derived function, and react to changes in the primitive's callback.
- No component watches an accessor with `createEffect`, or calls `new Trace` or `dispose`.
