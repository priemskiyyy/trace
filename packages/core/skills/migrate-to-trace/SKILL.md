---
name: migrate-to-trace
description: "Use when moving an application from direct analytics SDK calls (posthog.capture, amplitude.track, mixpanel.track, analytics.track, gtag event, identify, reset, register, opt_in) to Trace (@priemskiyyy/trace): inventorying calls, declaring the existing event names and properties, wrapping the same SDK instance in an adapter, replacing identify, reset, alias, register and group calls, moving opt-in and opt-out to consent, keeping feature flags and other unwrapped features on the SDK, screen views from the router, migrating one event at a time without double tracking, and restricting provider imports with ESLint."
metadata:
  purpose: "Teach a migration that keeps dashboards continuous and identity correct: the same SDK instance moves behind a destination, every provider call has one Trace equivalent, nothing is tracked twice, and the provider SDK ends up imported only by the module that builds the Trace."
  type: lifecycle
  library: "@priemskiyyy/trace"
  library_version: "0.1.0"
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

Read declare-events, trace-runtime, identify-users and gate-consent first. A migration moves the SDK the application already initializes behind a destination, then replaces each direct provider call with its Trace equivalent, one event at a time, until only the module that builds the Trace imports the SDK.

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

Keep the SDK's existing `init` and pass the same instance to the adapter. Declare the event names and property keys the provider already stores, `checkout_started` with `cart_id` here, so charts, funnels and cohorts keep working; renaming is a separate decision with its own dashboard migration. A gated SDK now starts opted out.

## Core Patterns

### Replace each provider call with its Trace equivalent

| Direct call                                                                                     | With Trace                                                                         |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `posthog.capture`, `amplitude.track`, `mixpanel.track`, `analytics.track`, `gtag("event", ...)` | `trace.track(name, properties)` against the registry                               |
| `identify(userId, traits)`, `setUserId`, `alias`                                                | `trace.user({ id, traits })` on sign-in                                            |
| `reset()` on sign-out                                                                           | `trace.user(null)`                                                                 |
| `people.set`, `setPersonProperties`, `Identify().set`                                           | `trace.traits({ ... })`, with `null` to remove                                     |
| `group(type, id, traits)`, `setGroup`                                                           | `trace.group(type, { id, traits })`, `null` to leave                               |
| `register` or super properties about the app, screen or flow                                    | `trace.context({ ... })`, `defaults.context` or a scope                            |
| `register` or super properties about the account                                                | traits, which a sign-out clears                                                    |
| `opt_in_capturing`, `opt_out_tracking`, `setOptOut`                                             | `trace.consent.set({ ... })` for a gated destination                               |
| `flush` on page hide                                                                            | `trace.flush({ timeout })`                                                         |
| feature flags, session replay, surveys, revenue APIs                                            | keep on the SDK, through `trace.destination(name).native` outside the Trace module |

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

### Keep the startup reset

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

An application that called the SDK's `reset` on sign-out relied on the SDK's storage to remember the user across reloads. Trace starts each page load from what your code sets, so reset a stateful SDK (posthog-js, Amplitude, Mixpanel, analytics-next) before `trace.start()` when nobody is signed in.

### Track screen views from the router

Trace has no automatic page or screen tracking. Disable the SDK's own page view capture only once a router listener tracks a declared event, such as `$pageview` above, outside any render. Autocapture, heatmaps and session replay stay SDK features: configure them in `init`, and know they run outside Trace's consent gate unless the SDK starts opted out.

### Migrate one event at a time

An event not yet moved keeps calling the SDK directly, outside Trace's consent, redaction and receipts. Move an event's every call site in one change, so it is never sent both ways, and move identity and consent calls in the first change: once Trace owns the user, a remaining direct `identify` or `reset` desynchronizes it.

### Keep provider imports in one module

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

A direct `identify` or `reset` next to `trace.user` changes the provider behind Trace's back, so Trace's next plan can skip the reset or identify that provider needs. Replace them with `trace.user`, keeping only the startup reset before `trace.start()`. Source: docs/users.md#what-each-provider-receives.

### HIGH: Renaming events and properties during the migration

`checkout_started` becoming `Checkout Started`, or `cart_id` becoming `cart.id`, starts a new series in the provider and silently empties every existing chart and funnel. Declare the stored names first; rename later as its own change. Source: docs/events.md#names.

### HIGH: Leaving the banner's opt-in calls

`posthog.opt_in_capturing()` in the banner beside a `consent` option fights Trace's own collection switch. Replace it with `trace.consent.set(...)`, and start the SDK opted out. Source: docs/consent.md#the-providers-own-collection.

### MEDIUM: Keeping account data in super properties

`posthog.register({ plan })` or a Mixpanel super property bypasses Trace's validation, redaction and receipts and rides on every event the SDK sends, and it is cleared only when the SDK's own reset runs. Move account data to traits and app data to `trace.context()`. Source: docs/native-access.md#what-stops-applying.

### MEDIUM: Expecting Trace to capture page views or clicks

Trace sends only what is tracked through it. Turning off the SDK's page view capture without a router listener loses page views; leaving both on doubles them when the listener tracks the same event. Source: docs/recipes.md#screen-views.

## Completion

- Searching the code for the SDK's `capture`, `track`, `identify`, `reset`, `register` and opt-in calls finds them only in the module that builds the Trace and the startup reset.
- The provider shows the same event names and property keys as before, with no doubled counts.
- The ESLint rule refuses a provider import outside the Trace module.
