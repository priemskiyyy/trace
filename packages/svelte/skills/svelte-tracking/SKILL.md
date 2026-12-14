---
name: svelte-tracking
description: "Use when tracking analytics events with Trace in Svelte 5 or SvelteKit (@priemskiyyy/trace-svelte): TraceProvider, the Register augmentation that types every utility, useTrace returning a readable value so calls are trace.current.track, useTraceStatus, useDestinationStatus with a string or getter, useConsent and its onChange callback, reading .current in markup, $derived or $effect instead of destructuring it, a consent banner, and why the utilities read idle and unknown until the component mounts. Not for creating, starting or configuring the Trace itself (trace-runtime)."
metadata:
  purpose: "Teach the Svelte binding: the Trace is created and started outside Svelte, the provider only publishes it, components track through trace.current in handlers, and the utilities are readable values whose current getter subscribes once mounted, read where Svelte tracks it rather than copied."
  type: framework
  library: "@priemskiyyy/trace-svelte"
  library_version: "0.1.0"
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

This skill builds on `@priemskiyyy/trace#trace-runtime` and `@priemskiyyy/trace#gate-consent`; read them first. `@priemskiyyy/trace-svelte` is a provider, `useTrace` and three utilities that observe the Trace's status, one destination's status and consent, for Svelte 5.7 or newer. It ships Svelte sources under the `svelte` export condition, so the application's own Svelte compiles it. It never starts, disposes or tracks anything.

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

The `Register` augmentation types every utility with this Trace: its event names and properties, destination names and purposes. The type-only import loads the binding's declarations, so the augmentation has a module to merge into even where only `.svelte` files import the binding; it adds nothing at runtime. Without it, the provider takes only an untyped Trace and refuses one that declares its events. Mounting the provider opens nothing and unmounting it disposes nothing. Start the Trace from code that runs only in the browser: the entry of a client-rendered app, or `hooks.client.ts` in SvelteKit.

## Core Patterns

### Track in handlers through `trace.current`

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

`useTrace()` returns `{ current }` holding the nearest provider's Trace; call it while the component is created, like any context reader. It throws `TraceError` `INVALID_CONFIGURATION` outside a provider. No utility tracks on mount.

### Read status and consent through `current`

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
</script>

{#if consent.current.analytics === "unknown"}
  <p>
    May we measure how the shop is used?
    <button type="button" onclick={handleAcceptClick}>Accept</button>
    <button type="button" onclick={handleDeclineClick}>Decline</button>
  </p>
{/if}
```

| Utility                      | `current`                                             |
| ---------------------------- | ----------------------------------------------------- |
| `useTraceStatus()`           | `{ state: "idle" \| "started" \| "disposed" }`        |
| `useDestinationStatus(name)` | `idle`, `ready`, `failed` with `error`, or `disposed` |
| `useConsent()`               | the decision for each purpose                         |

`current` is a getter over the Trace's own objects, read and never written. Each utility subscribes once its component mounts: on the server, and in the client until the mount, statuses read `idle` and every purpose `unknown`, so server markup and the hydrating render match. Read `current` in markup or `$derived`, where Svelte tracks it. React to a change in the utility's callback, not in an `$effect` that reads `current`: that effect acts on the placeholder first, and once per mounted component.

### Derive values and follow a changing destination

```svelte
<script lang="ts">
  import type { RegisteredDestinationName } from "@priemskiyyy/trace-svelte";
  import { useDestinationStatus } from "@priemskiyyy/trace-svelte";

  type DestinationBadgeProps = { name: RegisteredDestinationName };

  const props: DestinationBadgeProps = $props();
  const status = useDestinationStatus(
    () => props.name,
    (next) => {
      if (next.state === "failed") {
        console.warn("The destination did not open", next.error);
      }
    },
  );
  const isReady = $derived(status.current.state === "ready");
</script>

<span>{isReady ? "ready" : status.current.state}</span>
```

The name may be a string or a getter; a getter is followed when it changes, and one that recomputes to the same destination keeps its listeners. A name the Trace was not built with is a type error, and throws `INVALID_CONFIGURATION` while the component is created. Every utility has two forms, and one call can use both, as here:

- `const status = useDestinationStatus(name)` returns `{ current }`, which follows the value.
- `useDestinationStatus(name, onChange)` calls `onChange` with each later value.
- `const status = useDestinationStatus(name, onChange)` does both.

The callback runs for each change after the component mounts, never for the value read when the component was created, so read `current` for the current state. At the mount it catches up once if the value changed after the component was created; the placeholder never counts as a change. When a followed name switches to another destination, the listener moves without a catch-up call. It receives the value current when it runs, so it can skip an intermediate value but never the latest. It may return a promise; a throw or a rejection is reported as an uncaught error and never disturbs `current` or other listeners. Use it for a reaction that belongs to this component; a reaction for the whole app subscribes once at the app entry (trace-runtime).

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

The effect runs at the mount for a value that did not change, misses a value replaced before it reruns, runs once per mounted component, and stops when that component unmounts. A reaction for the whole app subscribes once at the app entry instead, and identifying the user stays in the auth library's own listener. Source: src/utilities/internal/useObservableValue.svelte.ts.

### HIGH: Calling `track` on the readable value

`useTrace().track(...)` does not compile: the Trace is `trace.current`. Read it inside the handler, `trace.current.track(...)`. Source: src/utilities/useTrace.ts.

### HIGH: Creating or disposing the Trace in a component

`new Trace(...)` in a component, or `trace.dispose()` in an `$effect` cleanup or `onDestroy`, builds a Trace per mount or ends tracking for good when a root remounts, because a disposed Trace never starts again. Create it in a module and start it from client code. Source: docs/svelte.md#traceprovider.

### HIGH: No `Register` augmentation

Without `declare module "@priemskiyyy/trace-svelte" { interface Register { trace: typeof trace } }`, the provider refuses the typed Trace and `trace.current.track` loses event names and properties. Source: src/types/Register.ts.

### MEDIUM: Passing `props.name` instead of a getter

`useDestinationStatus(props.name)` reads the name once while the component is created. Pass `() => props.name` so the utility follows it. Source: src/utilities/useDestinationStatus.ts.

## Completion

- One Trace is created in a module, registered through `Register`, and started from client-only code.
- Components track through `trace.current.track` in handlers, read every utility's `current` in markup or `$derived`, and react to changes in the utility's callback.
- No component destructures `current`, watches it with `$effect`, or calls `new Trace` or `dispose`.
