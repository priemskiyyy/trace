---
name: svelte-tracking
description: "Use when tracking analytics events from Svelte 5 or SvelteKit components with `@priemskiyyy/trace-svelte`: publishing the Trace through the provider, typing it with the Register augmentation, calling `trace.current.track` from click handlers, building a consent banner, showing the Trace's or a destination's status in markup or `$derived`, reacting to a status or consent change in a component, or finding out why a status reads idle or a purpose unknown before the mount. Not for creating, starting or configuring the Trace itself (trace-runtime)."
metadata:
  purpose: "Teach the Svelte binding: the Trace is created and started outside Svelte, the provider only publishes it, components track through trace.current in handlers, and the utilities are readable values whose current getter subscribes once mounted, read where Svelte tracks it rather than copied."
  type: framework
  library: "@priemskiyyy/trace-svelte"
  library_version: "0.1.1"
  framework: svelte
sources:
  - src/index.ts
  - src/types/ReadableValue.ts
  - src/utilities/useTrace.ts
  - src/utilities/useConsent.ts
  - src/utilities/useDestinationStatus.ts
  - priemskiyyy/trace:docs/svelte.md
  - priemskiyyy/trace:docs/server-rendering.md
requires:
  - "@priemskiyyy/trace#trace-runtime"
  - "@priemskiyyy/trace#gate-consent"
---

# Trace in Svelte

This skill builds on `@priemskiyyy/trace#trace-runtime` and `@priemskiyyy/trace#gate-consent`; read them first.

## Rules

- Create and start the Trace outside Svelte, and only publish it with `TraceProvider`; the binding never starts, disposes or tracks anything (Setup).
- Type the Trace through the `Register` augmentation, next to a type-only import of the binding (Setup).
- Track in event handlers through `trace.current.track`, never on mount (Track in handlers through `trace.current`).
- Read a utility's `current` in markup or `$derived`, and never destructure it (Read status and consent through `current`).
- React to a change in one component with the change callback, never with an `$effect` that reads `current` (Read a value, or react to its changes).
- Pass a getter when the destination name can change (Derive values and follow a changing destination).

## Setup

`@priemskiyyy/trace-svelte` needs Svelte 5.7 or newer. It is a provider, `useTrace` and three utilities that observe the Trace's status, one destination's status and consent. It ships Svelte sources under the `svelte` export condition, so the application's own Svelte compiles it.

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

import type {} from "@priemskiyyy/trace-svelte";

declare module "@priemskiyyy/trace-svelte" {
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

```svelte
<script lang="ts">
  import { TraceProvider } from "@priemskiyyy/trace-svelte";
  import type { Snippet } from "svelte";
  import { trace } from "src/trace";

  type AnalyticsProviderProps = { children: Snippet };

  const { children }: AnalyticsProviderProps = $props();
</script>

<TraceProvider {trace}>
  {@render children()}
</TraceProvider>
```

- The `Register` augmentation types every utility with this Trace: its event names and properties, destination names and purposes.
- The type-only import loads the binding's declarations, so the augmentation has a module to merge into even where only `.svelte` files import the binding. It adds nothing at runtime.
- Without the augmentation, the provider takes only an untyped Trace and refuses one that declares its events.
- Mounting the provider opens nothing, and unmounting it disposes nothing.
- Start the Trace from the app entry, which runs only in the browser: the entry of a client-rendered app, or `hooks.client.ts` in SvelteKit.

## Core Patterns

### Track in handlers through `trace.current`

Use it whenever a user action should send an event.

```svelte
<script lang="ts">
  import { useTrace } from "@priemskiyyy/trace-svelte";

  type CheckoutButtonProps = { cart: { id: string; total: number } };

  const props: CheckoutButtonProps = $props();
  const trace = useTrace();

  const handleCheckoutClick = () => {
    trace.current.track("Checkout Started", {
      cart: { id: props.cart.id },
      value: props.cart.total,
      currency: "EUR",
    });
  };
</script>

<button type="button" onclick={handleCheckoutClick}>Check out</button>
```

- `useTrace()` returns `{ current }` holding the nearest provider's Trace. Call it while the component is created, like any context reader.
- Outside a provider, `useTrace()` throws `TraceError` `INVALID_CONFIGURATION`.
- No utility tracks on mount.

### Read status and consent through `current`

Use it to render the Trace's status, one destination's status or a consent decision, as in this consent banner.

```svelte
<script lang="ts">
  import { useConsent, useTrace } from "@priemskiyyy/trace-svelte";

  const trace = useTrace();
  const consent = useConsent();

  const handleAcceptClick = () => {
    trace.current.consent.set({ analytics: "granted" });
    localStorage.setItem("consent.analytics", "granted");
  };

  const handleDeclineClick = () => {
    trace.current.consent.set({ analytics: "denied" });
    localStorage.setItem("consent.analytics", "denied");
  };

  const isDecided = $derived(consent.current.analytics !== "unknown");
</script>

{#if !isDecided}
  <p>
    May we measure how the shop is used?
    <button type="button" onclick={handleAcceptClick}>Accept</button>
    <button type="button" onclick={handleDeclineClick}>Decline</button>
  </p>
{/if}
```

| Utility                      | `current`                                            |
| ---------------------------- | ---------------------------------------------------- |
| `useTraceStatus()`           | an object whose `state` is idle, started or disposed |
| `useDestinationStatus(name)` | idle, ready, failed with an `error`, or disposed     |
| `useConsent()`               | the decision for each purpose                        |

- `current` is a getter over the Trace's own objects, read and never written.
- Each utility subscribes once its component mounts. On the server, and in the client until the mount, statuses read the placeholder `idle` and every purpose `unknown`, so server markup and the hydrating render match.
- Read `current` in markup or `$derived`, where Svelte tracks it.
- React to a change in the change callback, not in an `$effect` that reads `current`. That effect acts on the placeholder first, and runs once per mounted component.

### Read a value, or react to its changes

Use the read form to render a value, and the react form for a side effect that belongs to this component.

```svelte
<script lang="ts">
  import { useDestinationStatus } from "@priemskiyyy/trace-svelte";

  const status = useDestinationStatus("console", (next) => {
    if (next.state === "failed") {
      console.warn("The destination did not open", next.error);
    }
  });
</script>

<span>{status.current.state}</span>
```

Every utility has a read form and a react form, and one call can use both, as here:

| Form       | Call                                                  | Result                                 |
| ---------- | ----------------------------------------------------- | -------------------------------------- |
| Read form  | `const status = useDestinationStatus(name)`           | `{ current }`, which follows the value |
| React form | `useDestinationStatus(name, onChange)`                | calls `onChange` with each later value |
| Both       | `const status = useDestinationStatus(name, onChange)` | `{ current }` and the calls            |

| Situation                                             | The change callback                                                               |
| ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| A change after the component mounts                   | runs                                                                              |
| The value read when the component was created         | never runs for it, so read `current` for the current state                        |
| A change between creating the component and the mount | runs once at the mount to catch up                                                |
| The placeholder replaced at the mount                 | never runs, because the placeholder never counts as a change                      |
| A followed name switches to another destination       | the listener moves without a catch-up call                                        |
| The callback throws, or its promise rejects           | the error is reported as uncaught and never disturbs `current` or other listeners |

- The change callback receives the value current when it runs, so it can skip an intermediate value but never the latest.
- It may return a promise.
- Use it for a reaction that belongs to this component. A reaction for the whole app subscribes once at the app entry (trace-runtime).

### Derive values and follow a changing destination

Use it when the destination name comes from a prop or other state that can change.

```svelte
<script lang="ts">
  import type { RegisteredDestinationName } from "@priemskiyyy/trace-svelte";
  import { useDestinationStatus } from "@priemskiyyy/trace-svelte";

  type DestinationBadgeProps = { name: RegisteredDestinationName };

  const props: DestinationBadgeProps = $props();
  const status = useDestinationStatus(() => props.name);
  const isReady = $derived(status.current.state === "ready");
</script>

<span>{isReady ? "ready" : status.current.state}</span>
```

- The name may be a string or a getter.
- A getter is followed when it changes, and one that recomputes to the same destination keeps its listeners.
- A name the Trace was not built with is a type error, and throws `INVALID_CONFIGURATION` while the component is created.

## Common Mistakes

### HIGH: Destructuring `current`

Wrong:

```svelte
<script lang="ts">
  import { useConsent } from "@priemskiyyy/trace-svelte";

  const { current } = useConsent();
</script>

<span>{current.analytics}</span>
```

Correct:

```svelte
<script lang="ts">
  import { useConsent } from "@priemskiyyy/trace-svelte";

  const consent = useConsent();
</script>

<span>{consent.current.analytics}</span>
```

Destructuring calls the getter once, while the component is created and before it mounts, so the copy is `unknown` or `idle` forever. Keep the object and read `consent.current` where it is used. Source: src/types/ReadableValue.ts.

### HIGH: Watching `current` with `$effect`

Wrong:

```svelte
<script lang="ts">
  import { useDestinationStatus } from "@priemskiyyy/trace-svelte";

  const status = useDestinationStatus("console");

  $effect(() => {
    if (status.current.state === "failed") {
      console.warn("The destination did not open", status.current.error);
    }
  });
</script>

<span>{status.current.state}</span>
```

Correct:

```svelte
<script lang="ts">
  import { useDestinationStatus } from "@priemskiyyy/trace-svelte";

  const status = useDestinationStatus("console", (next) => {
    if (next.state === "failed") {
      console.warn("The destination did not open", next.error);
    }
  });
</script>

<span>{status.current.state}</span>
```

The effect runs at the mount for a value that did not change, and misses a value replaced before it reruns. It also runs once per mounted component and stops when that component unmounts. A reaction for the whole app subscribes once at the app entry instead, and identifying the user stays in the auth library's own listener. Source: src/utilities/internal/useObservableValue.svelte.ts.

### HIGH: Calling `track` on the readable value

Wrong:

```svelte expect-error=TS2339
<script lang="ts">
  import { useTrace } from "@priemskiyyy/trace-svelte";

  const trace = useTrace();

  const handleOpenClick = () => {
    trace.track("App Opened");
  };
</script>

<button type="button" onclick={handleOpenClick}>Open</button>
```

Correct:

```svelte
<script lang="ts">
  import { useTrace } from "@priemskiyyy/trace-svelte";

  const trace = useTrace();

  const handleOpenClick = () => {
    trace.current.track("App Opened");
  };
</script>

<button type="button" onclick={handleOpenClick}>Open</button>
```

`track` on the value `useTrace()` returns does not compile, because the Trace is `trace.current`. Read it inside the handler. Source: src/utilities/useTrace.ts.

### HIGH: Creating or disposing the Trace in a component

Wrong:

```svelte
<script lang="ts">
  import { Trace } from "@priemskiyyy/trace";
  import { console } from "@priemskiyyy/trace-console";
  import { TraceProvider } from "@priemskiyyy/trace-svelte";
  import { onDestroy } from "svelte";
  import type { Snippet } from "svelte";
  import { events } from "src/events";

  type AnalyticsProviderProps = { children: Snippet };

  const { children }: AnalyticsProviderProps = $props();
  const trace = new Trace({
    events,
    destinations: { console: console() },
    consent: { console: ["analytics"] },
  });

  onDestroy(() => {
    trace.dispose();
  });
</script>

<TraceProvider {trace}>
  {@render children()}
</TraceProvider>
```

Correct:

```svelte
<script lang="ts">
  import { TraceProvider } from "@priemskiyyy/trace-svelte";
  import type { Snippet } from "svelte";
  import { trace } from "src/trace";

  type AnalyticsProviderProps = { children: Snippet };

  const { children }: AnalyticsProviderProps = $props();
</script>

<TraceProvider {trace}>
  {@render children()}
</TraceProvider>
```

A Trace built in a component is a new Trace per mount, and disposing it in `onDestroy` or an `$effect` cleanup ends tracking for good when a root remounts, because a disposed Trace never starts again. Create it in a module and start it from the app entry. Source: docs/svelte.md#traceprovider.

### HIGH: No `Register` augmentation

Wrong:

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
```

Correct:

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

import type {} from "@priemskiyyy/trace-svelte";

declare module "@priemskiyyy/trace-svelte" {
  interface Register {
    trace: typeof trace;
  }
}
```

Without the augmentation, the provider refuses the typed Trace, and `trace.current.track` loses event names and properties. Source: src/types/Register.ts.

### MEDIUM: Passing `props.name` instead of a getter

`useDestinationStatus(props.name)` reads the name once while the component is created. Pass `() => props.name` so the utility follows it. Source: src/utilities/useDestinationStatus.ts.

## Completion

- Run `svelte-check`. If `trace.current.track` accepts an event name the Trace does not declare, add the `Register` augmentation and the type-only import from Setup.
- Run `grep -rn "trace.start()" src`. It must print one line, in the app entry. If it prints a line in a component or in code that also runs on the server, move the call to the client entry or `hooks.client.ts`.
- Run `grep -rnE "new Trace|\.dispose\(\)" src --include=*.svelte`. If it prints a line, create the Trace in `src/trace.ts` and start it from the app entry.
- Run `grep -rn "{ current }" src --include=*.svelte`. If it prints a line, keep the object and read `.current` where it is used.
- Run `grep -rn '\$effect' src --include=*.svelte`. If an effect reads a utility's `current`, move its body into the change callback.
- Run `grep -rn "\.track(" src --include=*.svelte`. If a hit runs while the component is created or on mount, move the call into an event handler.
