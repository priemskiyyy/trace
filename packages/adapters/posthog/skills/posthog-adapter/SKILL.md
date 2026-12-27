---
name: posthog-adapter
description: "Use when sending events to PostHog from a browser app with `@priemskiyyy/trace-posthog`: wiring the posthog-js instance the app initialized, keeping PostHog from collecting before consent, identifying users and groups, finding out why a property or an event did not arrive, and reading feature flags. Not for PostHog on a server (track-on-server)."
metadata:
  purpose: "Teach the browser PostHog destination: the app owns posthog-js and starts it opted out, Trace moves identity, person properties, groups and consent through PostHog's own calls, PostHog's reserved names are reported as losses rather than sent, and features Trace does not wrap stay on the SDK through native."
  type: core
  library: "@priemskiyyy/trace-posthog"
  library_version: "0.1.1"
sources:
  - src/posthog.ts
  - README.md
  - priemskiyyy/trace:docs/adapters/posthog.md
  - priemskiyyy/trace:docs/consent.md
requires:
  - "@priemskiyyy/trace#trace-runtime"
  - "@priemskiyyy/trace#gate-consent"
  - "@priemskiyyy/trace#identify-users"
---

# PostHog in the browser

This skill builds on `@priemskiyyy/trace#trace-runtime`, `@priemskiyyy/trace#gate-consent` and `@priemskiyyy/trace#identify-users`; read them first. `@priemskiyyy/trace-posthog` sends each event as one posthog-js `capture`, with the event's id as `uuid` and its timestamp, and imports no SDK: pass the posthog-js instance your application initialized.

## Rules

- Initialize posthog-js yourself, opted out with `opt_out_capturing_by_default: true` when the destination is gated, and pass it as `sdk` (Setup).
- Wrap one posthog-js instance in exactly one destination, and route events to it with `to` (mistake "Two destinations over one instance").
- Set identity with `trace.user`, `trace.traits` and `trace.group`, never with the SDK's own identify or reset (pattern "Identify users through Trace").
- Send values under your own names. PostHog's `$` names, `distinct_id` and `token` are left out (pattern "Read how an event reached PostHog").
- Leave cookieless mode off, and gate with Trace's consent (pattern "Gate PostHog's own collection with consent").
- Reach feature flags and other PostHog features through `native` (pattern "Use PostHog features through `native`").

## Setup

```ts
// src/trace.ts
import { Trace } from "@priemskiyyy/trace";
import { posthog } from "@priemskiyyy/trace-posthog";
import posthogJs from "posthog-js";
import { events } from "src/events";

posthogJs.init("phc_project_api_key", {
  api_host: "https://eu.i.posthog.com",
  opt_out_capturing_by_default: true,
});

export const trace = new Trace({
  events,
  destinations: { research: posthog({ sdk: posthogJs }) },
  consent: { research: ["analytics"] },
});
```

- `sdk` is the default export or an instance from `new PostHog()`, posthog-js 1.434 or later within 1.x.
- An instance that `init` has not run on fails the destination's start with `TraceError` `NOT_INITIALIZED`. Call `trace.start()` again after `init`; the events tracked meanwhile are delivered while they are still in the buffer.
- On React Native use `@priemskiyyy/trace-posthog-react-native`, and on a server `@priemskiyyy/trace-posthog-node`.

## Core Patterns

### Gate PostHog's own collection with consent

Use it whenever the destination needs a purpose, as `research` needs `analytics` in Setup.

```ts
import { trace } from "src/trace";

export const handleAcceptPress = () => {
  trace.consent.set({ analytics: "granted" });
};

export const handleDeclinePress = () => {
  trace.consent.set({ analytics: "denied" });
};
```

- Initialize posthog-js with `opt_out_capturing_by_default: true`, because PostHog collects page views, autocapture and session replay on its own.
- Once every purpose the destination needs is granted, Trace calls `opt_in_capturing({ captureEventName: false })`, so no `$opt_in` event is sent. When one is withdrawn, it calls `opt_out_capturing()`.
- `cookieless_mode: "always"` or `"on_reject"` cannot be gated. The destination's start fails with `TraceError` `UNSUPPORTED`.
- Autocapture, page views, session replay, surveys and feature flags are PostHog's own: configure them in `init`.

### Read how an event reached PostHog

Use the mapping when an event in PostHog differs from what was tracked.

```ts
import { trace } from "src/trace";

const status = await trace.track("Search Performed", { query: "shoes" })
  .settled;

console.log(status);
```

| Trace        | PostHog                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------- |
| `name`       | the event name, unchanged                                                                      |
| `properties` | the event's properties                                                                         |
| `context`    | the event's properties too, under its own; a shadowed context key is an `omitted` loss         |
| `id`         | `uuid`, which PostHog deduplicates on; the outcome's `event.id` is the uuid posthog-js answers |
| `timestamp`  | `timestamp`                                                                                    |
| `identity`   | the person PostHog holds, moved there by `identify` and `reset` before the event               |

- Every property or context key that begins with `$` is left out as an `omitted` loss. So is a key named `distinct_id` or `token`. posthog-js would read them as person changes, group changes or another person.
- An event named `$identify`, `$create_alias` or `$merge_dangerously` is skipped as unsupported.
- An event PostHog does not capture is dropped as `provider-filtered`. That happens when PostHog is:
  - opted out;
  - rate limited;
  - taking the visitor for a bot;
  - told to drop it by `before_send`.
- Evidence is `sdk-call-returned`: PostHog queued the event.

### Identify users through Trace

Use it in the sign-in and sign-out handlers.

```ts
import { trace } from "src/trace";

type SignedInUser = { id: string; plan: string };

export const handleSignedIn = (user: SignedInUser) => {
  trace.user({ id: user.id, traits: { plan: user.plan } });
};

export const handleSignedOut = () => {
  trace.user(null);
};
```

| Trace              | posthog-js                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------- |
| a user             | `identify(id)`                                                                            |
| traits             | `unsetPersonProperties(removed)`, then `setPersonProperties(values)`                      |
| a group membership | `group(type, id, traits)`; a group trait set to `null` arrives as `null`                  |
| leaving a group    | `register({ $groups })` without that type, from `getGroups()`                             |
| sign-out or switch | `reset()`, then the last consent choice applied again, because PostHog's reset forgets it |

- PostHog refuses placeholder ids, such as `anonymous` and `guest`. It also refuses `null`, `0` and `undefined`. The adapter reports such a user as `identity step unsupported`, and the events stay with the anonymous person.
- An id longer than PostHog keeps (200 characters, or `properties_string_max_length` if shorter) fails `identify` with `DELIVERY_FAILED`. That user's events are skipped as `identity-failed`, because PostHog would merge it with every id sharing the kept prefix.
- With `person_profiles: "never"`, users, traits and groups are reported as unsupported, and only the reset is sent.

### Use PostHog features through `native`

Use it for feature flags and every other PostHog feature Trace does not wrap.

```ts
import { trace } from "src/trace";

export const isNewCheckoutEnabled = () =>
  trace.destination("research").native?.isFeatureEnabled("new-checkout") ??
  false;
```

- `native` is the instance you passed, fully typed, and `null` until the destination is ready.
- Calls on it bypass Trace's validation, consent, redaction and receipts.

## Common Mistakes

### CRITICAL: posthog-js initialized opted in under a consent gate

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

Opted in, PostHog captures page views, autocapture and session replay before the visitor answers, and the gate covers only Trace's own events. Source: README.md#consent.

### HIGH: Calling `posthog.identify`, `reset` or `capture` directly

Wrong:

```ts
import posthogJs from "posthog-js";

export const handleSignedIn = (userId: string) => {
  posthogJs.identify(userId);
};

export const handleSignedOut = () => {
  posthogJs.reset();
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleSignedIn = (userId: string) => {
  trace.user({ id: userId });
};

export const handleSignedOut = () => {
  trace.user(null);
};
```

A direct `identify` or `reset` moves PostHog's person behind Trace's back, so a later plan can skip the reset this provider needs. A direct `capture` of a migrated event doubles it, so track it with `trace.track`. Reset the SDK yourself only before `trace.start()`, when nobody is signed in. When somebody else is, `heldUser: "reset"` on the Trace does it. Source: priemskiyyy/trace:docs/users.md#after-a-reload.

### HIGH: Sending `$`-prefixed properties through Trace

Wrong:

```ts
import { trace } from "src/trace";

trace.track("Plan Changed", { $set: { plan: "pro" } });
```

Correct:

```ts
import { trace } from "src/trace";

trace.traits({ plan: "pro" });
```

The event reaches PostHog without `$set`, which is reported as an `omitted` loss. Every `$` name is left out the same way, and so are `distinct_id` and `token`. Set person properties with `trace.traits`, and send other values under your own names. Source: README.md#how-an-event-is-mapped.

### HIGH: Two destinations over one instance

Wrong:

```ts
import { posthog } from "@priemskiyyy/trace-posthog";
import posthogJs from "posthog-js";

export const destinations = {
  research: posthog({ sdk: posthogJs }),
  product: posthog({ sdk: posthogJs }),
};
```

Correct:

```ts
import { posthog } from "@priemskiyyy/trace-posthog";
import posthogJs from "posthog-js";

export const destinations = {
  research: posthog({ sdk: posthogJs }),
};
```

Every event is sent twice. PostHog is one instance per application: register it once and route with `to`. Source: README.md#behavior.

### MEDIUM: Turning on cookieless mode

`cookieless_mode: "always"` or `"on_reject"` fails the destination's start with `UNSUPPORTED`, so every event waits and expires. Gate with Trace's consent and keep cookies opted out instead. Source: README.md#consent.

### MEDIUM: Expecting `trace.flush()` to send PostHog's batch

posthog-js has no flush: the destination answers `unsupported`, and PostHog sends on its own schedule. Source: README.md#behavior.

## Completion

- Searching `src` for `posthog({` finds one destination, and posthog-js is initialized once, with `opt_out_capturing_by_default: true` when the destination is gated. Otherwise remove the extra destination or add the option (mistakes "Two destinations over one instance" and "posthog-js initialized opted in under a consent gate").
- After consent, PostHog's activity view shows each event once, with the event's id as `uuid`, and no `$opt_in` event. An event shown twice means a second destination or a direct `capture`.
- Application code never calls the SDK's `capture`, `identify` or `opt_in_capturing`. It calls `reset` only before `trace.start()`, when nobody is signed in. Replace any other call with `trace.track`, `trace.user` or `trace.consent.set`. See the mistake "Calling `posthog.identify`, `reset` or `capture` directly".
