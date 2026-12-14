---
name: solid-tracking
description: "Use when tracking analytics from Solid or SolidStart components with `@priemskiyyy/trace-solid`: providing the Trace to the component tree, tracking from event handlers, building a consent banner, showing the Trace's or a destination's status, reacting when one of them changes, following a destination name from props, and values that read idle or unknown until the component mounts. Not for creating, starting or configuring the Trace itself (trace-runtime)."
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

Read `@priemskiyyy/trace#trace-runtime` and `@priemskiyyy/trace#gate-consent` first: this skill builds on them.

## Rules

- Create the Trace in a module, register it through `Register`, and start it from the app entry (Setup).
- Track in event handlers through `trace().track` (Track from an event handler).
- Read a primitive's accessor in JSX or a derived function, never copied once in the component body (Show status and consent from accessors).
- React to a change with the change callback, never with a `createEffect` that reads the accessor (Read a value, or react to its changes).
- Pass a destination name that can change as an accessor, `() => props.name` (Read a value, or react to its changes).
- Never create, start or dispose the Trace inside a component (Common Mistakes).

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

`@priemskiyyy/trace-solid` is a provider, `useTrace` and three primitives, for Solid 1.9 or newer. The primitives observe the Trace's status, one destination's status and consent. The package never starts, disposes or tracks anything.

- The `Register` augmentation types every primitive with this Trace: its event names and properties, its destination names and purposes. Without it, the provider takes only an untyped Trace and refuses one that declares its events.
- Mounting the provider opens nothing, and unmounting it disposes nothing.
- Start the Trace from the app entry, code that runs only in the browser: the entry of a client-rendered app, or `entry-client.tsx` in SolidStart.
- The examples carry a `jsxImportSource` pragma so they stand alone. A project sets `"jsxImportSource": "solid-js"` in its tsconfig instead.

## Core Patterns

### Track from an event handler

Use this whenever a user action is the event.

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

- `useTrace()` returns an accessor of the nearest provider's Trace. Call it while the component is created.
- Outside a provider, `useTrace()` throws `TraceError` `INVALID_CONFIGURATION`.
- No primitive tracks on mount.

### Show status and consent from accessors

Use this to render the Trace's status, a destination's status or the consent decisions, such as in a consent banner.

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

  const isDecided = () => consent().analytics !== "unknown";

  return (
    <Show when={!isDecided()}>
      <p>
        May we measure how the shop is used?
        <button onClick={handleAcceptClick}>Accept</button>
        <button onClick={handleDeclineClick}>Decline</button>
      </p>
    </Show>
  );
};
```

| Primitive                    | Its accessor reads                                    |
| ---------------------------- | ----------------------------------------------------- |
| `useTraceStatus()`           | `{ state }`, with the state idle, started or disposed |
| `useDestinationStatus(name)` | idle, ready, failed with its error, or disposed       |
| `useConsent()`               | the decision for each purpose                         |

- Each accessor returns the Trace's own objects, and its primitive subscribes in `onMount`.
- On the server, and in the client until the component mounts, every accessor reads the placeholder: statuses read `idle` and every purpose `unknown`. Solid keeps server markup as it is while hydrating, so a different first value would stay on screen.
- Read accessors in JSX or a derived function, where Solid tracks them.

### Read a value, or react to its changes

Use the read form to render a value and the react form to act when it changes; one call can use both, as here.

| Form       | Call                                                  | What it gives                          |
| ---------- | ----------------------------------------------------- | -------------------------------------- |
| Read form  | `const status = useDestinationStatus(name)`           | an accessor of the value               |
| React form | `useDestinationStatus(name, onChange)`                | calls `onChange` with each later value |
| Both       | `const status = useDestinationStatus(name, onChange)` | the accessor and the calls             |

`useTraceStatus` and `useConsent` have the same two forms, with the change callback as their only argument.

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

| When                                              | What the change callback does                                                                       |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| The value changes after the component mounted     | runs with the value current when it runs, so it can skip an intermediate value but never the latest |
| The component reads the value while it is created | never runs for that value: read the accessor for the current state                                  |
| The value changed between creation and the mount  | runs once at the mount to catch up; the placeholder never counts as a change                        |
| A followed name switches to another destination   | the listener moves to it without a catch-up call                                                    |
| The callback returns a promise                    | allowed                                                                                             |
| The callback throws or its promise rejects        | reported as an uncaught error, never disturbing the accessor or other listeners                     |

- The name may be a string or an accessor. An accessor is followed when it changes, and one that recomputes to the same destination keeps its listeners.
- A name the Trace was not built with is a type error, and throws `INVALID_CONFIGURATION` while the component is created.
- The change callback is for a reaction that belongs to this component. A reaction for the whole app subscribes once at the app entry (trace-runtime).
- A `createEffect` that reads the accessor instead acts on the placeholder first, and once per mounted component.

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

Wrong:

<!-- snippet: check -->

```tsx no-check expect-error=TS2339
/** @jsxImportSource solid-js */
import { useTrace } from "@priemskiyyy/trace-solid";

export const SearchButton = () => {
  const trace = useTrace();

  const handleSearchClick = () => {
    trace.track("Search Performed", { query: "shoes" });
  };

  return <button onClick={handleSearchClick}>Search</button>;
};
```

Correct:

```tsx
/** @jsxImportSource solid-js */
import { useTrace } from "@priemskiyyy/trace-solid";

export const SearchButton = () => {
  const trace = useTrace();

  const handleSearchClick = () => {
    trace().track("Search Performed", { query: "shoes" });
  };

  return <button onClick={handleSearchClick}>Search</button>;
};
```

`useTrace()` returns an accessor, so a `track` call on it does not compile. Call the accessor inside the handler, then `track`. Source: src/primitives/useTrace.ts.

### HIGH: Creating or disposing the Trace in a component

Wrong:

```tsx
/** @jsxImportSource solid-js */
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { TraceProvider } from "@priemskiyyy/trace-solid";
import { onCleanup } from "solid-js";
import type { JSX } from "solid-js";
import { events } from "src/events";

type RootProps = { children: JSX.Element };

export const Root = (props: RootProps) => {
  const trace = new Trace({
    events,
    destinations: { console: console() },
    consent: { console: ["analytics"] },
  });

  trace.start();
  onCleanup(trace.dispose);

  return <TraceProvider trace={trace}>{props.children}</TraceProvider>;
};
```

Correct:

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

A Trace created in a component is built again on every mount. Disposing it in `onCleanup` ends tracking for good when a root remounts during a hot update, so create it in a module and start it from the app entry, as in Setup. Source: docs/solid.md#traceprovider.

### HIGH: No `Register` augmentation

Wrong:

```ts
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: { console: console() },
  consent: { console: ["analytics"] },
});
```

Correct:

```ts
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

Without the augmentation, the provider refuses the typed Trace. `trace().track` also loses the event names and properties. Source: src/types/Register.ts.

### MEDIUM: Passing `props.name` instead of an accessor

`useDestinationStatus(props.name)` reads the name once. Pass `() => props.name` so the primitive follows it. Source: src/primitives/useDestinationStatus.ts.

## Completion

- Run `tsc --noEmit`: every `trace().track` call is typed by the registry. If `TraceProvider` refuses the Trace, add the `Register` augmentation from Setup.
- Run `grep -rnE "new Trace|dispose" src --include=*.tsx`: no component creates or disposes the Trace. If one does, move the Trace to a module and start it from the app entry.
- Run `grep -rn createEffect src`: no effect reads a primitive's accessor. If one does, move the reaction into that primitive's change callback.
- Load a page with a destination badge in the browser: it reads `idle` until the mount, then the destination's state, such as `ready`. If it stays `idle`, an accessor was copied in the component body; call it in JSX instead.
