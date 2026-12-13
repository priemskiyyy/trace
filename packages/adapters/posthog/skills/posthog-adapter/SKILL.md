---
name: posthog-adapter
description: "Use when sending Trace (@priemskiyyy/trace) events to PostHog in the browser with @priemskiyyy/trace-posthog: posthog({ sdk }) over the posthog-js instance the app initialized, initializing with opt_out_capturing_by_default for consent, NOT_INITIALIZED until init runs and retrying trace.start, cookieless_mode refused as UNSUPPORTED, $-prefixed, distinct_id and token properties omitted, $identify events skipped, placeholder and over-long user ids, reset reapplying consent, person_profiles never, no flush, one instance per destination, and feature flags through native. Not for posthog-node (track-on-server) or posthog-react-native."
metadata:
  purpose: "Teach the browser PostHog destination: the app owns posthog-js and starts it opted out, Trace moves identity, person properties, groups and consent through PostHog's own calls, PostHog's reserved names are reported as losses rather than sent, and features Trace does not wrap stay on the SDK through native."
  type: core
  library: "@priemskiyyy/trace-posthog"
  library_version: "0.1.0"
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

This skill builds on `@priemskiyyy/trace#trace-runtime`, `@priemskiyyy/trace#gate-consent` and `@priemskiyyy/trace#identify-users`; read them first. `@priemskiyyy/trace-posthog` sends each event as one posthog-js `capture`, with the event's id as `uuid` and its timestamp. It imports no SDK: pass the posthog-js instance your application initialized. On React Native use `@priemskiyyy/trace-posthog-react-native`, and on a server `@priemskiyyy/trace-posthog-node`.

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

`sdk` is the default export or an instance from `new PostHog()`, posthog-js 1.434 or later within 1.x. An instance `init` has not run on fails the destination's start with `TraceError` `NOT_INITIALIZED`; call `trace.start()` again after `init`, and the events tracked meanwhile are delivered while they are still in the buffer.

## Core Patterns

### Let Trace switch PostHog's own collection

Initialize posthog-js with `opt_out_capturing_by_default: true` when the destination is gated, because PostHog collects page views, autocapture and session replay on its own. Trace calls `opt_in_capturing({ captureEventName: false })` once every purpose the destination needs is granted, so no `$opt_in` event is sent, and `opt_out_capturing()` when one is withdrawn. `cookieless_mode: "always"` or `"on_reject"` cannot be gated, so the start fails with `TraceError` `UNSUPPORTED`. Autocapture, page views, session replay, surveys and feature flags are PostHog's own: configure them in `init`.

### Know how an event is mapped

| Trace        | PostHog                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------- |
| `name`       | the event name, unchanged                                                                      |
| `properties` | the event's properties                                                                         |
| `context`    | the event's properties too, under its own; a shadowed context key is an `omitted` loss         |
| `id`         | `uuid`, which PostHog deduplicates on; the receipt's `event.id` is the uuid posthog-js answers |
| `timestamp`  | `timestamp`                                                                                    |
| `identity`   | the person PostHog holds, moved there by `identify` and `reset` before the event               |

Every property or context key beginning with `$`, and `distinct_id` and `token`, is left out as an `omitted` loss, because posthog-js would read them as person changes, group changes or another person. An event named `$identify`, `$create_alias` or `$merge_dangerously` is `skipped: unsupported`. An event PostHog does not capture (opted out, rate limited, taken for a bot, dropped by `before_send`) is `dropped: provider-filtered`. Evidence is `sdk-call-returned`: PostHog queued it.

### Know what identity becomes

| Trace              | posthog-js                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------- |
| a user             | `identify(id)`                                                                            |
| traits             | `unsetPersonProperties(removed)`, then `setPersonProperties(values)`                      |
| a group membership | `group(type, id, traits)`; a group trait set to `null` arrives as `null`                  |
| leaving a group    | `register({ $groups })` without that type, from `getGroups()`                             |
| sign-out or switch | `reset()`, then the last consent choice applied again, because PostHog's reset forgets it |

PostHog refuses placeholder ids such as `anonymous`, `guest`, `null`, `0` or `undefined`; the adapter reports such a user as `identity step unsupported` and the events stay with the anonymous person. An id longer than PostHog keeps (200 characters, or `properties_string_max_length` if shorter) fails `identify` with `DELIVERY_FAILED`, and that user's events are skipped as `identity-failed`, because PostHog would merge it with every id sharing the kept prefix. With `person_profiles: "never"`, users, traits and groups are reported as unsupported and only the reset is sent.

### Use PostHog features through `native`

```ts
import { trace } from "src/trace";

export const isNewCheckoutEnabled = () =>
  trace.destination("research").native?.isFeatureEnabled("new-checkout") ??
  false;
```

`native` is the instance you passed, fully typed, and `null` until the destination is ready. Calls on it bypass Trace's validation, consent, redaction and receipts.

## Common Mistakes

### CRITICAL: posthog-js initialized opted in under a consent gate

Wrong:

```ts
import posthogJs from "posthog-js";

posthogJs.init("phc_project_api_key", { api_host: "https://eu.i.posthog.com" });
```

Correct: add `opt_out_capturing_by_default: true`, as in Setup. Opted in, PostHog captures page views, autocapture and session replay before the visitor answers, and the gate covers only Trace's own events. Source: README.md#consent.

### HIGH: Calling `posthog.identify`, `reset` or `capture` directly

A direct `identify` or `reset` moves PostHog's person behind Trace's back, so a later plan can skip the reset this provider needs; a direct `capture` of a migrated event doubles it. Use `trace.user`, `trace.user(null)` and `trace.track`; reset the SDK yourself only before `trace.start()` when nobody is signed in. Source: priemskiyyy/trace:docs/users.md#after-a-reload.

### HIGH: Sending `$`-prefixed properties through Trace

In `trace.track("Plan Changed", { $set: { plan: "pro" } })`, the event reaches PostHog without `$set`: it is an `omitted` loss, as is every `$` name, `distinct_id` and `token`. Set person properties with `trace.traits`, and send other values under your own names. Source: README.md#how-an-event-is-mapped.

### HIGH: Two destinations over one instance

`{ research: posthog({ sdk: posthogJs }), product: posthog({ sdk: posthogJs }) }` sends every event twice. PostHog is one instance per application: register it once and route with `to`. Source: README.md#behavior.

### MEDIUM: Turning on cookieless mode

`cookieless_mode: "always"` or `"on_reject"` fails the destination's start with `UNSUPPORTED`, so every event waits and expires. Gate with Trace's consent and keep cookies opted out instead. Source: README.md#consent.

### MEDIUM: Expecting `trace.flush()` to send PostHog's batch

posthog-js has no flush: the destination answers `unsupported` and PostHog sends on its own schedule. Source: README.md#behavior.

## Completion

- posthog-js is initialized once, opted out when gated, and wrapped by one destination.
- After consent, events reach PostHog with the event's id as `uuid`, and no `$opt_in` event appears.
- No application code calls `posthog.capture`, `identify`, `reset` or `opt_in_capturing`.
