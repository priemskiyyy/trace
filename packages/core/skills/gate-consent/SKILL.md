---
name: gate-consent
description: "Use when gating analytics destinations behind cookie or tracking consent with Trace (@priemskiyyy/trace): the consent option mapping destinations to purposes, trace.consent.set, get and subscribe, restoring a stored decision before trace.start, building a consent banner, initializing provider SDKs opted out so they collect nothing before consent, what Trace drops and switches off while a purpose is not granted, and consent per request on a server. Not for consent banners in components specifically (the framework skills' useConsent) or Google consent mode."
metadata:
  purpose: "Teach how Trace gates each destination behind purposes: decisions start unknown and fail closed, events for a closed destination are dropped rather than held, provider SDKs are initialized opted out so Trace can switch their own collection, and decisions are stored and restored by the application."
  type: core
  library: "@priemskiyyy/trace"
  library_version: "0.1.0"
sources:
  - src/utils/Trace.ts
  - src/types/TraceConsent.ts
  - src/utils/internal/consent/ConsentState.ts
  - priemskiyyy/trace:docs/consent.md
  - priemskiyyy/trace:docs/servers.md
requires:
  - trace-runtime
---

# Consent

Read trace-runtime first. The `consent` option names the purposes each destination needs. A destination is open while every purpose it needs is `granted`, and closed otherwise; a destination the option does not name is never gated.

## Setup

```ts
// src/trace.ts
import { Trace } from "@priemskiyyy/trace";
import { http } from "@priemskiyyy/trace-http";
import { mixpanel } from "@priemskiyyy/trace-mixpanel";
import { posthog } from "@priemskiyyy/trace-posthog";
import mixpanelBrowser from "mixpanel-browser";
import posthogJs from "posthog-js";
import { events } from "src/events";

posthogJs.init("phc_project_api_key", {
  api_host: "https://eu.i.posthog.com",
  opt_out_capturing_by_default: true,
});

mixpanelBrowser.init("YOUR_PROJECT_TOKEN", {
  opt_out_tracking_by_default: true,
});

export const trace = new Trace({
  events,
  destinations: {
    research: posthog({ sdk: posthogJs }),
    marketing: mixpanel({ sdk: mixpanelBrowser }),
    backend: http({ request: async () => {} }),
  },
  consent: { research: ["analytics"], marketing: ["analytics", "advertising"] },
});
```

```ts
// src/main.ts
import type { ConsentDecision } from "@priemskiyyy/trace";
import { trace } from "src/trace";

const stored = localStorage.getItem("consent.analytics");

const getStoredDecision = (): ConsentDecision => {
  if (stored === "granted" || stored === "denied") {
    return stored;
  }

  return "unknown";
};

trace.consent.set({ analytics: getStoredDecision() });
trace.start();
```

Every purpose starts `unknown`. The purposes are typed from the `consent` option, so a misspelled purpose does not compile. Each entry must be that destination's own list of purpose strings; one that is not, or one that names a destination you never configured, throws `TraceError` `INVALID_CONFIGURATION` from the constructor. Trace keeps no decision across page loads or app launches, so restore it before `trace.start()`: a gated destination then opens with the decision it will keep.

## Core Patterns

### Change decisions and observe them

```ts
import { trace } from "src/trace";

export const handleAccept = () => {
  trace.consent.set({ analytics: "granted", advertising: "denied" });
  localStorage.setItem("consent.analytics", "granted");
};

const showAnalyticsDecision = () => {
  console.log(`analytics: ${trace.consent.get().analytics}`);
};

showAnalyticsDecision();

export const stopWatchingConsent = trace.consent.subscribe(
  showAnalyticsDecision,
);
```

`set` changes only the purposes it names. A decision other than `unknown`, `granted` or `denied` is taken as `denied`, and a purpose the option never named changes nothing; both are reported in the `consent changed` diagnostic. `get()` answers the current decisions as one object, and `subscribe(listener)` calls back with nothing once every destination has been told of a change, never at once. In components, read decisions with the binding's `useConsent`.

### Know what a closed destination gets

| While a destination is closed              | Trace                                                                                                |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| an event is tracked                        | drops it for that destination at acceptance and holds nothing, so the receipt has no slot for it     |
| every destination it could reach is closed | drops the event as `consent` before it is validated, sanitized or kept                               |
| the user or the traits change              | plans no identity step for it; the provider catches up when it opens again                           |
| a purpose is revoked                       | drops what was waiting for that destination as `consent`, and switches the provider's collection off |
| every purpose is granted                   | switches the provider's collection on, then brings its identity up to date                           |

Consent is checked again right before each hand-off, so a revocation that lands between `track` and the hand-off wins. An event already handed to a provider is not recalled. Events tracked while a destination was closed are never delivered later.

### Initialize the SDK opted out and let Trace switch it

An SDK can collect on its own before Trace starts and outside Trace's calls: page views, autocapture, sessions, lifecycle events. Initialize a gated SDK opted out. Where the adapter has a reversible `collection` switch, Trace turns it off when the destination opens closed or closes, and on when it opens open or every purpose is granted. A switch that throws or rejects is recorded as `destination collection failed`, and the destination goes on.

| Adapter                  | Initialize it opted out with                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| Amplitude                | `optOut: true` in the `init` options                                                        |
| Ampli                    | `client: { configuration: { optOut: true } }` in `ampli.load`                               |
| PostHog                  | `opt_out_capturing_by_default: true`                                                        |
| PostHog on React Native  | `defaultOptIn: false` and `captureAppLifecycleEvents: false`                                |
| Mixpanel                 | `opt_out_tracking_by_default: true`                                                         |
| Segment on React Native  | no opted-out start: keep `trackAppLifecycleEvents` and `trackDeepLinks` off, their defaults |
| Google Analytics         | `window["ga-disable-<measurement id>"] = true` before the first `gtag` call                 |
| Firebase                 | `window["ga-disable-<measurement id>"] = true` before `getAnalytics`                        |
| Firebase on React Native | `"analytics_auto_collection_enabled": false` in `firebase.json`                             |

Segment and RudderStack in the browser, Heap, Plausible, Umami, Fathom, Vercel and Mixpanel on React Native have no `collection`, because their SDKs have no switch Trace can turn off and on without harm. For those, Trace's own gate is the whole gate: while consent is closed Trace hands the provider nothing, and what the SDK collects by itself depends on how you load it. Trace never calls a provider's consent mode, such as `gtag("consent", ...)`: that belongs to your consent platform.

### Gate each request on a server

```ts
import { Trace } from "@priemskiyyy/trace";
import { posthog } from "@priemskiyyy/trace-posthog-node";
import type { PostHog } from "posthog-node";
import { events } from "src/events";

export const startForRequest = (client: PostHog, hasConsent: boolean) => {
  const trace = new Trace({
    events,
    destinations: { research: posthog({ sdk: client }) },
    consent: { research: ["analytics"] },
  });

  trace.consent.set({ analytics: hasConsent ? "granted" : "denied" });
  trace.start();

  return trace;
};
```

The server adapters have no `collection`: one client serves every request, so a provider-level opt-out would silence other visitors. Each per-request Trace gates its own destination (track-on-server).

## Common Mistakes

### CRITICAL: A gated SDK initialized opted in

Wrong:

```ts
import posthogJs from "posthog-js";

posthogJs.init("phc_project_api_key", { api_host: "https://eu.i.posthog.com" });
```

Correct:

```ts
import posthogJs from "posthog-js";

posthogJs.init("phc_project_api_key", {
  api_host: "https://eu.i.posthog.com",
  opt_out_capturing_by_default: true,
});
```

Trace's gate covers only the events it hands over. An SDK initialized opted in captures page views, autocapture and sessions before the visitor answers, whatever the `consent` option says. Source: docs/consent.md#the-providers-own-collection.

### HIGH: Not restoring the stored decision before `start`

Without `trace.consent.set(stored)` before `trace.start()`, every gated destination opens closed on each page load, drops every event until the banner code runs, and is switched off and on again. Store the answer yourself (or let your consent platform do it) and set it first. Source: docs/consent.md#decisions.

### HIGH: Expecting events from before the grant to arrive

Consent is not a buffer. An event tracked while a destination was closed is dropped for it at acceptance, and a revocation drops what was waiting. Track an event that must reach a gated destination after `consent.set` grants it. Source: docs/consent.md#what-a-gate-does.

### HIGH: Switching the SDK's opt-in yourself for a gated destination

Calling `posthogJs.opt_in_capturing()` or `mixpanelBrowser.opt_out_tracking()` from the banner while the destination is in the `consent` option fights Trace's own switch, and the two drift apart on the next change. Set decisions with `trace.consent.set` only. A destination the option does not name never receives `collection`, so an SDK you gate yourself stays yours to switch. Source: docs/consent.md#the-providers-own-collection.

### MEDIUM: Treating `unknown` as allowed

`unknown` and `denied` both close a destination, and any decision other than `unknown`, `granted` or `denied` counts as `denied`. Show the banner while a purpose is `unknown`, and grant explicitly. Source: docs/consent.md#what-a-gate-does.

### MEDIUM: Copying decisions into a variable

`const analytics = trace.consent.get().analytics` at startup is stale after the first answer. Read `get()` at the moment of the decision, or subscribe. Source: src/types/TraceConsent.ts.

## Completion

- Before an answer, the gated destinations' receipts have no slot and the provider's network panel shows no requests from its own collection.
- After `trace.consent.set({ analytics: "granted" })`, events reach the gated destination, and the `consent changed` diagnostic lists the decisions.
- A reload restores the stored decision before `trace.start()`, so no banner shows for a visitor who already answered.
