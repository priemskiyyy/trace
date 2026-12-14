---
name: vue-tracking
description: "Use when tracking analytics events with Trace in Vue 3 or Nuxt (@priemskiyyy/trace-vue): TraceProvider, the Register augmentation that types every composable, useTrace returning a computed ref so calls are trace.value.track, useTraceStatus, useDestinationStatus with a string, ref or getter, useConsent and its onChange callback instead of copying values into refs, a consent banner, and why the composables read idle and unknown until the component mounts, on the server and in the client. Not for creating, starting or configuring the Trace itself (trace-runtime)."
metadata:
  purpose: "Teach the Vue binding: the Trace is created and started outside Vue, the provider only publishes it, components track through trace.value in handlers, and the composables are read-only refs that subscribe once mounted, so no component copies status or consent into its own state."
  type: framework
  library: "@priemskiyyy/trace-vue"
  library_version: "0.1.0"
  framework: vue
sources:
  - src/index.ts
  - src/context/TraceProvider.ts
  - src/composables/useTrace.ts
  - src/composables/useConsent.ts
  - src/composables/useDestinationStatus.ts
  - src/composables/internal/useObservableValue.ts
  - priemskiyyy/trace:docs/vue.md
  - priemskiyyy/trace:docs/server-rendering.md
requires:
  - "@priemskiyyy/trace#trace-runtime"
  - "@priemskiyyy/trace#gate-consent"
---

# Trace in Vue

This skill builds on `@priemskiyyy/trace#trace-runtime` and `@priemskiyyy/trace#gate-consent`; read them first. `@priemskiyyy/trace-vue` is a provider, `useTrace` and three composables that observe the Trace's status, one destination's status and consent, for Vue 3.5 or newer. It never starts, disposes or tracks anything.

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

import type {} from "@priemskiyyy/trace-vue";

declare module "@priemskiyyy/trace-vue" {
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

```vue
<script setup lang="ts">
import { TraceProvider } from "@priemskiyyy/trace-vue";
import { trace } from "src/trace";
</script>

<template>
  <TraceProvider :trace="trace">
    <Application />
  </TraceProvider>
</template>
```

The `Register` augmentation types every composable with this Trace: its event names and properties, destination names and purposes. The type-only import loads the binding's declarations, so the augmentation has a module to merge into even where only `.vue` files import the binding; it adds nothing at runtime. Without it, the provider takes only an untyped Trace and refuses one that declares its events. Mounting the provider opens nothing and unmounting it disposes nothing, so a remount or a hot update never closes the SDKs. Start the Trace from code that runs only in the browser: the entry of a client-rendered app, or a `.client` plugin in Nuxt.

## Core Patterns

### Track in handlers through `trace.value`

```vue
<script setup lang="ts">
import { useTrace } from "@priemskiyyy/trace-vue";

type CheckoutButtonProps = { cart: { id: string; total: number } };

const props = defineProps<CheckoutButtonProps>();
const trace = useTrace();

const handleCheckoutClick = () => {
  trace.value.track("Checkout Started", {
    cart: { id: props.cart.id },
    value: props.cart.total,
    currency: "EUR",
  });
};
</script>

<template>
  <button type="button" @click="handleCheckoutClick">Check out</button>
</template>
```

`useTrace()` returns a computed ref of the nearest provider's Trace; call it in `setup`, like any injection. It throws `TraceError` `INVALID_CONFIGURATION` outside a provider. Tracking needs no composable of its own, and none tracks on mount.

### Read status and consent as refs

```vue
<script setup lang="ts">
import { useConsent, useTrace } from "@priemskiyyy/trace-vue";

const trace = useTrace();
const consent = useConsent();

const handleAcceptClick = () => {
  trace.value.consent.set({ analytics: "granted" });
  localStorage.setItem("consent.analytics", "granted");
};

const handleDeclineClick = () => {
  trace.value.consent.set({ analytics: "denied" });
  localStorage.setItem("consent.analytics", "denied");
};
</script>

<template>
  <p v-if="consent.analytics === 'unknown'">
    May we measure how the shop is used?
    <button type="button" @click="handleAcceptClick">Accept</button>
    <button type="button" @click="handleDeclineClick">Decline</button>
  </p>
</template>
```

| Composable                   | Ref value                                             |
| ---------------------------- | ----------------------------------------------------- |
| `useTraceStatus()`           | `{ state: "idle" \| "started" \| "disposed" }`        |
| `useDestinationStatus(name)` | `idle`, `ready`, `failed` with `error`, or `disposed` |
| `useConsent()`               | the decision for each purpose                         |

Each returns a read-only computed ref over the Trace's own objects, auto-unwrapped in templates. Each subscribes in `onMounted`: on the server, and in the client until the component mounts, statuses read `idle` and every purpose `unknown`, even when the Trace already started or consent was restored. In `setup`, read them only through the ref, never once into a plain variable.

### Follow a changing destination and react to changes

```vue
<script setup lang="ts">
import type { RegisteredDestinationName } from "@priemskiyyy/trace-vue";
import { useDestinationStatus } from "@priemskiyyy/trace-vue";

type DestinationBadgeProps = { destination: RegisteredDestinationName };

const props = defineProps<DestinationBadgeProps>();
const status = useDestinationStatus(
  () => props.destination,
  (next) => {
    if (next.state === "failed") {
      console.warn("The destination did not open", next.error);
    }
  },
);
</script>

<template>
  <span>{{ status.state }}</span>
</template>
```

Every composable has two forms, and one call can use both, as here:

- `const status = useDestinationStatus(name)` returns a ref that follows the value.
- `useDestinationStatus(name, onChange)` calls `onChange` with each later value.
- `const status = useDestinationStatus(name, onChange)` does both.

The callback runs for each change after the component mounts, never for the value `setup` read, so read the ref for the current state. At the mount it catches up once if the value changed after `setup` read it; the placeholder never counts as a change. When a followed name switches to another destination, the listener moves without a catch-up call. It receives the value current when it runs, so it can skip an intermediate value but never the latest. It may return a promise; a throw or a rejection is reported as an uncaught error and never disturbs the ref or other listeners. Use it for a reaction that belongs to this component; a reaction for the whole app subscribes once at the app entry (trace-runtime).

The name may be a string, a ref or a getter; a ref or getter is followed when it changes, while a plain `props.destination` is read once. A name the Trace was not built with is a type error, and throws `INVALID_CONFIGURATION` in `setup`.

## Common Mistakes

### HIGH: Calling `track` on the ref

Wrong: `const trace = useTrace(); trace.track("App Opened")`. Correct: `trace.value.track("App Opened")`. `useTrace()` returns a `ComputedRef`, not the Trace, and in a template it is unwrapped, so script code and template code differ. Source: src/composables/useTrace.ts.

### HIGH: Copying a value out of the ref in `setup`

Wrong: `const { analytics } = useConsent().value` or `const isReady = useDestinationStatus("console").value.state === "ready"` in `setup`. `setup` runs before the mount, so the copy is always `unknown` or `idle` and never changes. Keep the ref and read `.value` where the decision is made, or use `computed`. Source: src/composables/internal/useObservableValue.ts.

### HIGH: Watching the composable's ref with `watch`

Wrong:

```vue
<script setup lang="ts">
import { useDestinationStatus } from "@priemskiyyy/trace-vue";
import { watch } from "vue";

const status = useDestinationStatus("console");

watch(status, (next) => {
  if (next.state === "failed") {
    console.warn("The destination did not open", next.error);
  }
});
</script>

<template>
  <span>{{ status.state }}</span>
</template>
```

Correct:

```vue
<script setup lang="ts">
import { useDestinationStatus } from "@priemskiyyy/trace-vue";

const status = useDestinationStatus("console", (next) => {
  if (next.state === "failed") {
    console.warn("The destination did not open", next.error);
  }
});
</script>

<template>
  <span>{{ status.state }}</span>
</template>
```

The watcher also fires for the jump from the placeholder at the mount, which is no change, misses a value replaced before it flushes, runs once per mounted component, and stops when that component unmounts. A reaction for the whole app subscribes once at the app entry instead, and identifying the user stays in the auth library's own listener. Source: src/composables/internal/useObservableValue.ts.

### HIGH: Creating or disposing the Trace in a component

`new Trace(...)` in `setup`, or `trace.dispose()` in `onUnmounted`, builds a Trace per mount or ends tracking when a root component remounts, and a disposed Trace never starts again. Create it in a module and start it from client code, as in Setup. Source: docs/vue.md#traceprovider.

### HIGH: No `Register` augmentation

Without `declare module "@priemskiyyy/trace-vue" { interface Register { trace: typeof trace } }`, the provider refuses the typed Trace and `trace.value.track` loses event names and properties. Source: src/types/Register.ts.

### MEDIUM: Passing a prop value instead of a getter

`useDestinationStatus(props.destination)` reads the name once in `setup`. Pass `() => props.destination` or `toRef(props, "destination")` so the composable follows it. Source: src/composables/useDestinationStatus.ts.

### MEDIUM: Tracking in `setup` or a render function

`setup` also runs during server rendering, where the browser Trace is never started, and a render function runs on every update. Track in event handlers and router hooks such as `router.afterEach`. Source: docs/tracking.md#where-to-track.

## Completion

- One Trace is created in a module, registered through `Register`, and started from client-only code.
- Script code tracks through `trace.value.track`, from handlers only.
- No component copies a status or consent out of its ref, watches it with `watch`, or calls `new Trace` or `dispose`.
