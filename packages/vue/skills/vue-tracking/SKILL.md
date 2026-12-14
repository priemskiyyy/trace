---
name: vue-tracking
description: "Use when tracking analytics events from Vue 3 or Nuxt components with `@priemskiyyy/trace-vue`: publishing the Trace through the provider, typing it with the Register augmentation, calling `trace.value.track` from click handlers, building a consent banner, showing the Trace's or a destination's status, reacting to a status or consent change in a component, or finding out why a status reads idle or a purpose unknown on the server and before the mount. Not for creating, starting or configuring the Trace itself (trace-runtime)."
metadata:
  purpose: "Teach the Vue binding: the Trace is created and started outside Vue, the provider only publishes it, components track through trace.value in handlers, and the composables are read-only refs that subscribe once mounted, so no component copies status or consent into its own state."
  type: framework
  library: "@priemskiyyy/trace-vue"
  library_version: "0.1.1"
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

This skill builds on `@priemskiyyy/trace#trace-runtime` and `@priemskiyyy/trace#gate-consent`; read them first.

## Rules

- Create and start the Trace outside Vue, and only publish it with `TraceProvider`; the binding never starts, disposes or tracks anything (Setup).
- Type the Trace through the `Register` augmentation, next to a type-only import of the binding (Setup).
- Track in event handlers and router hooks through `trace.value.track`, never in `setup` or on mount (Track in handlers through `trace.value`).
- Render status and consent from the composable's ref, never from a copy of `.value` made in `setup` (Read status and consent as refs).
- React to a change in one component with the change callback, never with `watch` on the ref (Read a value, or react to its changes).
- Pass a getter or a ref when the destination name can change (Follow a changing destination).

## Setup

`@priemskiyyy/trace-vue` needs Vue 3.5 or newer. It is a provider, `useTrace` and three composables that observe the Trace's status, one destination's status and consent.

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

- The `Register` augmentation types every composable with this Trace: its event names and properties, destination names and purposes.
- The type-only import loads the binding's declarations, so the augmentation has a module to merge into even where only `.vue` files import the binding. It adds nothing at runtime.
- Without the augmentation, the provider takes only an untyped Trace and refuses one that declares its events.
- Mounting the provider opens nothing, and unmounting it disposes nothing, so a remount or a hot update never closes the SDKs.
- Start the Trace from the app entry, which runs only in the browser: the entry of a client-rendered app, or a `.client` plugin in Nuxt.

## Core Patterns

### Track in handlers through `trace.value`

Use it whenever a user action or a route change should send an event.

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

- `useTrace()` returns a computed ref of the nearest provider's Trace. Call it in `setup`, like any injection.
- Outside a provider, `useTrace()` throws `TraceError` `INVALID_CONFIGURATION`.
- Tracking needs no composable of its own, and no composable tracks on mount.

### Read status and consent as refs

Use it to render the Trace's status, one destination's status or a consent decision, as in this consent banner.

```vue
<script setup lang="ts">
import { useConsent, useTrace } from "@priemskiyyy/trace-vue";
import { computed } from "vue";

const trace = useTrace();
const consent = useConsent();
const isDecided = computed(() => consent.value.analytics !== "unknown");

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
  <p v-if="!isDecided">
    May we measure how the shop is used?
    <button type="button" @click="handleAcceptClick">Accept</button>
    <button type="button" @click="handleDeclineClick">Decline</button>
  </p>
</template>
```

| Composable                   | Ref value                                            |
| ---------------------------- | ---------------------------------------------------- |
| `useTraceStatus()`           | an object whose `state` is idle, started or disposed |
| `useDestinationStatus(name)` | idle, ready, failed with an `error`, or disposed     |
| `useConsent()`               | the decision for each purpose                        |

- Each composable returns a read-only computed ref over the Trace's own objects, and templates unwrap it.
- Each composable subscribes in `onMounted`. On the server, and in the client until the mount, statuses read the placeholder `idle` and every purpose `unknown`.
- The placeholder shows even when the Trace already started or consent was restored.
- In `setup`, read them only through the ref, never once into a plain variable.

### Read a value, or react to its changes

Use the read form to render a value, and the react form for a side effect that belongs to this component.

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

Every composable has a read form and a react form, and one call can use both, as here:

| Form       | Call                                                  | Result                                 |
| ---------- | ----------------------------------------------------- | -------------------------------------- |
| Read form  | `const status = useDestinationStatus(name)`           | a ref that follows the value           |
| React form | `useDestinationStatus(name, onChange)`                | calls `onChange` with each later value |
| Both       | `const status = useDestinationStatus(name, onChange)` | the ref and the calls                  |

| Situation                                       | The change callback                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| A change after the component mounts             | runs                                                                            |
| The value `setup` read                          | never runs for it, so read the ref for the current state                        |
| A change between `setup` and the mount          | runs once at the mount to catch up                                              |
| The placeholder replaced at the mount           | never runs, because the placeholder never counts as a change                    |
| A followed name switches to another destination | the listener moves without a catch-up call                                      |
| The callback throws, or its promise rejects     | the error is reported as uncaught and never disturbs the ref or other listeners |

- The change callback receives the value current when it runs, so it can skip an intermediate value but never the latest.
- It may return a promise.
- Use it for a reaction that belongs to this component. A reaction for the whole app subscribes once at the app entry (trace-runtime).

### Follow a changing destination

Use it when the destination name comes from a prop or other state that can change.

```vue
<script setup lang="ts">
import type { RegisteredDestinationName } from "@priemskiyyy/trace-vue";
import { useDestinationStatus } from "@priemskiyyy/trace-vue";

type DestinationBadgeProps = { destination: RegisteredDestinationName };

const props = defineProps<DestinationBadgeProps>();
const status = useDestinationStatus(() => props.destination);
</script>

<template>
  <span>{{ status.state }}</span>
</template>
```

- The name may be a string, a ref or a getter.
- A ref or a getter is followed when it changes, while a plain `props.destination` is read once.
- A name the Trace was not built with is a type error, and throws `INVALID_CONFIGURATION` in `setup`.

## Common Mistakes

### HIGH: Calling `track` on the ref

Wrong:

```vue expect-error=TS2339
<script setup lang="ts">
import { useTrace } from "@priemskiyyy/trace-vue";

const trace = useTrace();

const handleOpenClick = () => {
  trace.track("App Opened");
};
</script>

<template>
  <button type="button" @click="handleOpenClick">Open</button>
</template>
```

Correct:

```vue
<script setup lang="ts">
import { useTrace } from "@priemskiyyy/trace-vue";

const trace = useTrace();

const handleOpenClick = () => {
  trace.value.track("App Opened");
};
</script>

<template>
  <button type="button" @click="handleOpenClick">Open</button>
</template>
```

`useTrace()` returns a `ComputedRef`, not the Trace. A template unwraps it, so script code and template code differ. Source: src/composables/useTrace.ts.

### HIGH: Copying a value out of the ref in `setup`

Wrong:

```vue
<script setup lang="ts">
import { useConsent, useDestinationStatus } from "@priemskiyyy/trace-vue";

const isDecided = useConsent().value.analytics !== "unknown";
const isReady = useDestinationStatus("console").value.state === "ready";
</script>

<template>
  <p v-if="!isDecided">May we measure how the shop is used?</p>
  <span>{{ isReady ? "ready" : "not ready" }}</span>
</template>
```

Correct:

```vue
<script setup lang="ts">
import { useConsent, useDestinationStatus } from "@priemskiyyy/trace-vue";
import { computed } from "vue";

const consent = useConsent();
const status = useDestinationStatus("console");
const isDecided = computed(() => consent.value.analytics !== "unknown");
const isReady = computed(() => status.value.state === "ready");
</script>

<template>
  <p v-if="!isDecided">May we measure how the shop is used?</p>
  <span>{{ isReady ? "ready" : "not ready" }}</span>
</template>
```

`setup` runs before the mount, so each copy is read from `unknown` or `idle` and never changes. Keep the ref and read `.value` where the decision is made, or use `computed`. Source: src/composables/internal/useObservableValue.ts.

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

The watcher fires for the jump from the placeholder at the mount, which is no change, and misses a value replaced before it flushes. It also runs once per mounted component and stops when that component unmounts. A reaction for the whole app subscribes once at the app entry instead, and identifying the user stays in the auth library's own listener. Source: src/composables/internal/useObservableValue.ts.

### HIGH: Creating or disposing the Trace in a component

Wrong:

```vue
<script setup lang="ts">
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { TraceProvider } from "@priemskiyyy/trace-vue";
import { onUnmounted } from "vue";
import { events } from "src/events";

const trace = new Trace({
  events,
  destinations: { console: console() },
  consent: { console: ["analytics"] },
});

onUnmounted(() => {
  trace.dispose();
});
</script>

<template>
  <TraceProvider :trace="trace">
    <Application />
  </TraceProvider>
</template>
```

Correct:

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

A Trace built in `setup` is a new Trace per mount, and disposing it in `onUnmounted` ends tracking when a root component remounts, because a disposed Trace never starts again. Create it in a module and start it from the app entry, as in Setup. Source: docs/vue.md#traceprovider.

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

import type {} from "@priemskiyyy/trace-vue";

declare module "@priemskiyyy/trace-vue" {
  interface Register {
    trace: typeof trace;
  }
}
```

Without the augmentation, the provider refuses the typed Trace, and `trace.value.track` loses event names and properties. Source: src/types/Register.ts.

### MEDIUM: Passing a prop value instead of a getter

`useDestinationStatus(props.destination)` reads the name once in `setup`. Pass `() => props.destination` or `toRef(props, "destination")` so the composable follows it. Source: src/composables/useDestinationStatus.ts.

### MEDIUM: Tracking in `setup` or a render function

`setup` also runs during server rendering, where the browser Trace is never started. A render function runs on every update. Track in event handlers and router hooks such as `router.afterEach`. Source: docs/tracking.md#where-to-track.

## Completion

- Run `vue-tsc --noEmit`. If `trace.value.track` accepts an event name the Trace does not declare, add the `Register` augmentation and the type-only import from Setup.
- Run `grep -rn "trace.start()" src`. It must print one line, in the app entry. If it prints a line in a component or in code that also runs on the server, move the call to the client entry or a Nuxt `.client` plugin.
- Run `grep -rnE "new Trace|\.dispose\(\)" src --include=*.vue`. If it prints a line, create the Trace in `src/trace.ts` and start it from the app entry.
- Run `grep -rnE "use(Consent|TraceStatus|DestinationStatus)\(.*\)\.value" src`. If it prints a line, keep the ref and read `.value` where the decision is made, or use `computed`.
- Run `grep -rn "watch(" src --include=*.vue`. If a watcher reads a composable's ref, move its body into the change callback.
- Run `grep -rn "\.track(" src --include=*.vue`. If a hit is in `setup` or a render function, move the call into an event handler or a router hook.
