---
name: migrate-to-trace
description: "Use when moving an app from direct analytics SDK calls, such as PostHog, Amplitude, Mixpanel, Segment or Google Analytics, to `@priemskiyyy/trace`: keeping the existing event names and dashboards, putting the same SDK instance behind a destination, replacing identify, reset, super property and opt-in calls, keeping feature flags on the SDK, tracking page views from the router, moving one event at a time without double counting, and blocking direct SDK imports with ESLint."
metadata:
  purpose: "Teach a migration that keeps dashboards continuous and identity correct: the same SDK instance moves behind a destination, every provider call has one Trace equivalent, nothing is tracked twice, and the provider SDK ends up imported only by the module that builds the Trace."
  type: lifecycle
  library: "@priemskiyyy/trace"
  library_version: "0.1.2"
sources:
  - priemskiyyy/trace:docs/recipes.md
  - priemskiyyy/trace:docs/native-access.md
  - priemskiyyy/trace:docs/users.md
  - priemskiyyy/trace:docs/context-and-scopes.md
  - priemskiyyy/trace:docs/consent.md
requires:
  - declare-events
  - trace-runtime
  - identify-users
  - gate-consent
---

# Migrating to Trace

Read declare-events, trace-runtime, identify-users and gate-consent first. A migration moves the SDK the app already initializes behind a destination. Then it replaces each direct provider call with its Trace equivalent, one event at a time, until only the module that builds the Trace imports the SDK.

## Rules

- Keep the SDK's own `init`, and pass that same instance to the adapter (Setup).
- Declare the event names and property keys the provider already stores, and rename later in a separate change (Setup).
- Replace each provider call with its Trace equivalent, and keep unwrapped SDK features on `trace.destination(name).native` (Replace each provider call with its Trace equivalent).
- Move identity and consent calls in the first change, then every call site of one event per change (Move one event at a time).
- Reset a stateful SDK before `trace.start()` when nobody is signed in (Reset the SDK at startup when nobody is signed in).
- Track page views from a router listener before turning off the SDK's own capture (Track page views from the router).
- Let only the Trace module and the app entry import the SDK, enforced with ESLint (Keep provider imports in one module).

## Setup

```ts
// src/trace.ts
import { event, Trace } from "@priemskiyyy/trace";
import { posthog } from "@priemskiyyy/trace-posthog";
import posthogJs from "posthog-js";

posthogJs.init("phc_project_api_key", {
  api_host: "https://eu.i.posthog.com",
  opt_out_capturing_by_default: true,
});

export const trace = new Trace({
  events: {
    checkout_started: event<{ cart_id: string; value: number }>(),
    $pageview: event<{ path: string }>(),
  },
  destinations: { research: posthog({ sdk: posthogJs }) },
  consent: { research: ["analytics"] },
});
```

Keep the SDK's existing `init`, and pass the same instance to the adapter. Declare the event names and property keys the provider already stores, such as `checkout_started` with `cart_id` here, so charts, funnels and cohorts keep working. Renaming is a separate decision with its own dashboard migration. A gated SDK now starts opted out.

## Core Patterns

### Replace each provider call with its Trace equivalent

Use it for every direct SDK call you find in the inventory.

| Direct call                                                                                              | With Trace                                                                         |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `posthog.capture`, `amplitude.track`, `mixpanel.track`, `analytics.track`, `gtag("event", name, params)` | `trace.track(name, properties)` against the registry                               |
| `identify(userId, traits)`, `setUserId`, `alias`                                                         | `trace.user({ id, traits })` on sign-in                                            |
| `reset()` on sign-out                                                                                    | `trace.user(null)`                                                                 |
| `people.set`, `setPersonProperties`, `Identify().set`                                                    | `trace.traits(traits)`, with `null` to remove a trait                              |
| `group(type, id, traits)`, `setGroup`                                                                    | `trace.group(type, { id, traits })`, with `null` to leave                          |
| `register` or super properties about the app, screen or flow                                             | `trace.context(context)`, `defaults.context` or a scope                            |
| `register` or super properties about the account                                                         | Traits, which a sign-out clears                                                    |
| `opt_in_capturing`, `opt_out_tracking`, `setOptOut`                                                      | `trace.consent.set(decisions)` for a gated destination                             |
| `flush` on page hide                                                                                     | `trace.flush({ timeout })`                                                         |
| Feature flags, session replay, surveys, revenue APIs                                                     | Keep on the SDK, through `trace.destination(name).native` outside the Trace module |

```ts
import { trace } from "src/trace";

export const handleSignedIn = (user: { id: string; plan: string }) => {
  trace.user({ id: user.id, traits: { plan: user.plan } });
};

export const handleCheckout = (cart: { id: string; total: number }) => {
  trace.track("checkout_started", { cart_id: cart.id, value: cart.total });
};

export const handleSignedOut = () => {
  trace.user(null);
};

export const isNewCheckoutEnabled = () =>
  trace.destination("research").native?.isFeatureEnabled("new-checkout") ??
  false;
```

### Reset the SDK at startup when nobody is signed in

Use it when the old code called the SDK's `reset` on sign-out.

```ts
import posthogJs from "posthog-js";
import { trace } from "src/trace";

export const startAnalytics = (session: { user: { id: string } } | null) => {
  if (session === null) {
    posthogJs.reset();
    trace.start();
    return;
  }

  trace.user(session.user);
  trace.start();
};
```

- The old code relied on the SDK's storage to remember the user across reloads.
- Trace starts each page load from what your code sets.
- Reset a stateful SDK before `trace.start()` when nobody is signed in. Stateful SDKs include posthog-js, Amplitude, Mixpanel and analytics-next.
- Where somebody else can be signed in at the next launch, replace the code that compared the two users with `heldUser: "reset"` on the Trace (identify-users).
- Put this function in the app entry, `src/main.ts` here, the one other file the ESLint rule below allows to import the SDK.

### Track page views from the router

Use it before you turn off the SDK's own page view capture.

```ts
import { trace } from "src/trace";

export const handleRouteChanged = (path: string) => {
  trace.track("$pageview", { path });
};
```

- Trace has no automatic page or screen tracking. Call this from the router's navigation listener, outside any render.
- Disable the SDK's own page view capture only once the listener tracks a declared event, such as `$pageview` here.
- Autocapture, heatmaps and session replay stay SDK features, configured in `init`.
- They run outside Trace's consent gate unless the SDK starts opted out.

### Move one event at a time

Use it to plan the order of the migration's changes.

1. Move every identity and consent call in the first change. Once Trace owns the user, a remaining direct `identify` or `reset` desynchronizes it.
2. Move one event per change, with every call site of that event in the same change, so the event is never sent both ways.
3. Leave an event that is not yet moved on its direct SDK call. It runs outside Trace's consent, redaction and receipts until its change lands.

### Keep provider imports in one module

Use it once the first event is migrated, so new direct calls fail the lint.

```js
export default [
  {
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "posthog-js",
                "mixpanel-browser",
                "@amplitude/analytics-browser",
                "@segment/analytics-next",
              ],
              message:
                "Track through the Trace, or reach the SDK through trace.destination(name).native.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/trace.ts", "src/main.ts"],
    rules: { "no-restricted-imports": "off" },
  },
];
```

## Common Mistakes

### CRITICAL: Tracking an event both ways

Wrong:

```ts
import posthogJs from "posthog-js";
import { trace } from "src/trace";

export const handleCheckout = (cart: { id: string; total: number }) => {
  posthogJs.capture("checkout_started", { cart_id: cart.id });
  trace.track("checkout_started", { cart_id: cart.id, value: cart.total });
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleCheckout = (cart: { id: string; total: number }) => {
  trace.track("checkout_started", { cart_id: cart.id, value: cart.total });
};
```

The PostHog destination already sends every `checkout_started` to the same project, so a leftover direct call doubles the event in every chart. Source: docs/recipes.md#migrating-from-direct-provider-calls.

### HIGH: Leaving the SDK's identify and reset calls in place

Wrong:

```ts
import posthogJs from "posthog-js";
import { trace } from "src/trace";

export const handleSignedOut = () => {
  posthogJs.reset();
  trace.user(null);
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleSignedOut = () => {
  trace.user(null);
};
```

A direct `identify` or `reset` next to `trace.user` changes the provider behind Trace's back, so Trace's next plan can skip the reset or identify that provider needs. Keep only the startup reset before `trace.start()`. Source: docs/users.md#what-each-provider-receives.

### HIGH: Renaming events and properties during the migration

Wrong:

```ts
import { event } from "@priemskiyyy/trace";

export const events = {
  "Checkout Started": event<{ cart: { id: string }; value: number }>(),
};
```

Correct:

```ts
import { event } from "@priemskiyyy/trace";

export const events = {
  checkout_started: event<{ cart_id: string; value: number }>(),
};
```

A new event name, or `cart.id` in place of `cart_id`, starts a new series in the provider and silently empties every existing chart and funnel. Declare the stored names first, and rename later as its own change. Source: docs/events.md#names.

### HIGH: Leaving the banner's opt-in calls

Wrong:

```ts
import posthogJs from "posthog-js";

export const handleBannerAccepted = () => {
  posthogJs.opt_in_capturing();
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleBannerAccepted = () => {
  trace.consent.set({ analytics: "granted" });
};
```

A direct opt-in beside a `consent` option fights Trace's own collection switch. Set the decision on the Trace, and start the SDK opted out as in Setup. Source: docs/consent.md#the-providers-own-collection.

### MEDIUM: Keeping account data in super properties

`posthog.register({ plan })` or a Mixpanel super property bypasses Trace's validation, redaction and receipts, and rides on every event the SDK sends. It is cleared only when the SDK's own reset runs. Move account data to traits and app data to `trace.context()`. Source: docs/native-access.md#what-stops-applying.

### MEDIUM: Expecting Trace to capture page views or clicks

Trace sends only what is tracked through it. Turning off the SDK's page view capture without a router listener loses page views. Leaving both on doubles them when the listener tracks the same event. Source: docs/recipes.md#screen-views.

## Completion

- Search the code for the SDK's capture, track, identify, reset, register and opt-in calls, for example `grep -rnE "posthog(Js)?\.(capture|identify|reset|register|opt_in_capturing)" src`. Hits may remain only in the module that builds the Trace and in the startup reset; replace any other hit from the call table.
- Compare the provider's event list and property keys with the ones before the migration. They must match, with no doubled counts; a doubled count means a direct call to that event remains.
- Import the SDK in a file outside the Trace module and run ESLint. It must report `no-restricted-imports`; if it does not, check the rule's patterns and its `files` override.
