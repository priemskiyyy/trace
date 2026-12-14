---
name: gate-consent
description: "Use when gating analytics behind cookie or tracking consent with `@priemskiyyy/trace`: deciding which consent purposes each destination needs, setting, reading and watching decisions, restoring a stored decision on startup, wiring a consent banner, initializing provider SDKs opted out so they collect nothing before consent, knowing what a closed destination drops, and gating each server request. Not for reading decisions in components with useConsent (react-tracking, vue-tracking, solid-tracking, svelte-tracking) or Google consent mode."
metadata:
  purpose: "Teach how Trace gates each destination behind purposes: decisions start unknown and fail closed, events for a closed destination are dropped rather than held, provider SDKs are initialized opted out so Trace can switch their own collection, and decisions are stored and restored by the application."
  type: core
  library: "@priemskiyyy/trace"
  library_version: "0.1.1"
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

Read trace-runtime first. The `consent` option names the purposes each destination needs. A destination is open while every purpose it needs is `granted`, and closed otherwise. A destination the option does not name is never gated.

## Rules

- Name the purposes each gated destination needs in the `consent` option (Setup).
- Restore the stored decision with `trace.consent.set` before `trace.start()` (Setup, mistake "Not restoring the stored decision before `start`").
- Initialize every gated SDK opted out, and let Trace switch its collection (pattern "Initialize the SDK opted out and let Trace switch it").
- Change decisions only with `trace.consent.set`, never through the SDK's own opt-in (mistake "Switching the SDK's opt-in yourself for a gated destination").
- Track an event that must reach a gated destination after the grant, because consent is not a buffer (pattern "Expect nothing for a closed destination").
- Leave Google consent mode and other provider consent modes to your consent platform. Trace never calls them.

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

- Every purpose starts `unknown`.
- The purposes are typed from the `consent` option, so a misspelled purpose does not compile.
- Each entry must be that destination's own list of purpose strings. An entry that is not, or one that names a destination you never configured, makes the constructor throw `TraceError` `INVALID_CONFIGURATION`.
- Trace keeps no decision across page loads or app launches. Restore it before `trace.start()`, so a gated destination opens with the decision it will keep.

## Core Patterns

### Change decisions and observe them

Use `set` when the visitor answers the banner, and `get` or `subscribe` to show the current decisions.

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

- `set` changes only the purposes it names.
- The decisions are `unknown`, `granted` and `denied`. Any other value is taken as `denied`. A purpose the option never named changes nothing. The `consent changed` diagnostic reports both.
- `get()` answers the current decisions as one object. `subscribe(listener)` calls back with no arguments once every destination has been told of a change, and never at once.
- In components, read decisions with the binding's `useConsent`.

### Expect nothing for a closed destination

Use this table to know what Trace does for a destination while a purpose it needs is not granted.

```ts
import { trace } from "src/trace";

trace.consent.set({ analytics: "denied" });
trace.track("App Opened");

trace.consent.set({ analytics: "granted", advertising: "granted" });
trace.track("App Opened");
```

| While a destination is closed, when        | Trace                                                                                                |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| an event is tracked                        | drops it for that destination at acceptance and holds nothing, so the receipt has no slot for it     |
| every destination it could reach is closed | drops the event as `consent` before it is validated, sanitized or kept                               |
| the user or the traits change              | plans no identity step for it. The provider catches up when it opens again                           |
| a purpose is revoked                       | drops what was waiting for that destination as `consent`, and switches the provider's collection off |
| every purpose is granted                   | switches the provider's collection on, then brings its identity up to date                           |

- In the example, the first `App Opened` reaches only `backend`, which the option does not gate. The second reaches all three destinations.
- Consent is checked again right before each hand-off, so a revocation that lands between `track` and the hand-off wins.
- An event already handed to a provider is not recalled.
- Events tracked while a destination was closed are never delivered later.

### Initialize the SDK opted out and let Trace switch it

Do this for every gated SDK, because an SDK can collect on its own before Trace starts and outside Trace's calls: page views, autocapture, sessions and lifecycle events.

```ts
import * as Amplitude from "@amplitude/analytics-browser";

Amplitude.init("amplitude_api_key", { optOut: true });
```

| Adapter                                  | Before consent                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| Amplitude                                | Initialize with `optOut: true` in the `init` options                                        |
| Ampli                                    | Load with `client: { configuration: { optOut: true } }` in `ampli.load`                     |
| PostHog                                  | Initialize with `opt_out_capturing_by_default: true`                                        |
| PostHog on React Native                  | Initialize with `defaultOptIn: false` and `captureAppLifecycleEvents: false`                |
| Mixpanel                                 | Initialize with `opt_out_tracking_by_default: true`                                         |
| Segment on React Native                  | No opted-out start. Keep `trackAppLifecycleEvents` and `trackDeepLinks` off, their defaults |
| Google Analytics                         | Set `window["ga-disable-<measurement id>"] = true` before the first `gtag` call             |
| Firebase                                 | Set `window["ga-disable-<measurement id>"] = true` before `getAnalytics`                    |
| Firebase on React Native                 | Set `"analytics_auto_collection_enabled": false` in `firebase.json`                         |
| Segment or RudderStack in the browser    | No `collection`. Trace's own gate is the whole gate                                         |
| Heap, Plausible, Umami, Fathom or Vercel | No `collection`. Trace's own gate is the whole gate                                         |
| Mixpanel on React Native                 | No `collection`. Trace's own gate is the whole gate                                         |

- Where the adapter has a reversible `collection` switch, Trace turns it off when the destination opens closed or closes. Trace turns it on when the destination opens open or every purpose is granted.
- A switch that throws or rejects is recorded as `destination collection failed`, and the destination goes on.
- An adapter has no `collection` when its SDK has no switch Trace can turn off and on without harm. While consent is closed, Trace hands that provider nothing, and what the SDK collects by itself depends on how you load it.
- Trace never calls a provider's consent mode, such as Google's `gtag` consent commands. That belongs to your consent platform.

### Gate each request on a server

Use this in a server handler, where each request carries its own visitor's decision.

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

- The server adapters have no `collection`. One client serves every request, so a provider-level opt-out would silence other visitors.
- Each per-request Trace gates its own destination (track-on-server).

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

Wrong:

```ts
import { trace } from "src/trace";

trace.start();

export const handleAccept = () => {
  trace.consent.set({ analytics: "granted" });
  localStorage.setItem("consent.analytics", "granted");
};
```

Correct:

```ts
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

Without the restore, every gated destination opens closed on each page load, drops every event until the banner code runs, and is switched off and on again. Store the answer yourself, or let your consent platform store it, and set it before `trace.start()`. Source: docs/consent.md#decisions.

### HIGH: Expecting events from before the grant to arrive

Wrong:

```ts
import { trace } from "src/trace";

trace.track("App Opened");

export const handleAccept = () => {
  trace.consent.set({ analytics: "granted" });
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleAccept = () => {
  trace.consent.set({ analytics: "granted" });
  trace.track("App Opened");
};
```

Consent is not a buffer. An event tracked while a destination was closed is dropped for it at acceptance, and a revocation drops what was waiting. Source: docs/consent.md#what-a-gate-does.

### HIGH: Switching the SDK's opt-in yourself for a gated destination

Wrong:

```ts
import posthogJs from "posthog-js";
import { trace } from "src/trace";

export const handleAccept = () => {
  posthogJs.opt_in_capturing();
  trace.consent.set({ analytics: "granted" });
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleAccept = () => {
  trace.consent.set({ analytics: "granted" });
};
```

Calling the SDK's own switch, such as `posthogJs.opt_in_capturing()` or `mixpanelBrowser.opt_out_tracking()`, while the destination is in the `consent` option fights Trace's switch, and the two drift apart on the next change. A destination the option does not name never receives `collection`, so an SDK you gate yourself stays yours to switch. Source: docs/consent.md#the-providers-own-collection.

### MEDIUM: Treating `unknown` as allowed

`unknown` and `denied` both close a destination. Any value other than the three decisions counts as `denied`. Show the banner while a purpose is `unknown`, and grant explicitly. Source: docs/consent.md#what-a-gate-does.

### MEDIUM: Copying decisions into a variable

`const analytics = trace.consent.get().analytics` at startup is stale after the first answer. Read `get()` at the moment of the decision, or subscribe. Source: src/types/TraceConsent.ts.

## Completion

- Before an answer, the gated destinations' receipts have no slot, and the provider's network panel shows no requests from its own collection. If the SDK still sends requests, initialize it opted out as the table in "Initialize the SDK opted out and let Trace switch it" says.
- After `trace.consent.set({ analytics: "granted" })`, events reach the gated destination, and the `consent changed` diagnostic lists the decisions. If they do not, check that every purpose the destination needs is granted.
- A reload restores the stored decision before `trace.start()`, so no banner shows for a visitor who already answered. If the banner shows again, store the answer when the visitor gives it, and set it before `trace.start()`.
- `grep -rnE "opt_(in|out)_(capturing|tracking)\(" src` finds no call for a destination in the `consent` option. Replace any you find with `trace.consent.set`.
