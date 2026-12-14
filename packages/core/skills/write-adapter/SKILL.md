---
name: write-adapter
description: "Use when writing a Trace (@priemskiyyy/trace) adapter for an analytics provider that has no package, or a custom destination: AnalyticsAdapter and AnalyticsSession, a cold factory taking the SDK as a structural sdk option, open throwing TraceError NOT_INITIALIZED or UNSUPPORTED, track answering TrackResult with evidence and losses instead of throwing, identify, traits, group, reset, collection, flush and dispose, context.now and context.currentGeneration, and the testAnalyticsAdapter conformance suite from @priemskiyyy/trace/testing. Not for sending events to your own endpoint (http-adapter)."
metadata:
  purpose: "Teach the adapter contract: an adapter maps one sanitized event onto one provider and owns no policy, answers what happened instead of throwing, claims only the evidence its SDK proves, implements only the methods its provider can honor, and passes the shared conformance suite."
  type: core
  library: "@priemskiyyy/trace"
  library_version: "0.1.0"
sources:
  - src/types/AnalyticsAdapter.ts
  - src/types/AnalyticsSession.ts
  - src/types/TrackResult.ts
  - src/types/TrackContext.ts
  - src/testing/testAnalyticsAdapter.ts
  - priemskiyyy/trace:docs/writing-an-adapter.md
  - priemskiyyy/trace:packages/adapters/console/src/console.ts
requires:
  - trace-runtime
---

# Writing an adapter

Read trace-runtime first. An adapter maps one sanitized event onto one provider and nothing more. Validation, redaction, identity planning, consent, buffering and deadlines all happen before it is called, and the core never branches on an adapter's name. Before writing one, check for a package: Trace ships adapters for PostHog, Amplitude, Ampli, Mixpanel, Segment, RudderStack, Google Analytics, Firebase, Heap, Plausible, Umami, Fathom and Vercel, server and React Native variants, a console and a generic HTTP adapter.

## Setup

```ts
// src/pulse.ts
import type { AnalyticsAdapter, MappingLoss } from "@priemskiyyy/trace";
import { TraceError } from "@priemskiyyy/trace";

export type PulseLike = {
  isLoaded: () => boolean;
  capture: (
    name: string,
    properties: Record<string, unknown>,
    options: { uuid: string; timestamp: number },
  ) => boolean;
  identify: (id: string) => void;
  setUserProperties: (set: Record<string, unknown>, unset: string[]) => void;
  reset: () => void;
  optOut: () => void;
  optIn: () => void;
};

const mergeContext = (
  properties: Record<string, unknown>,
  context: Record<string, unknown>,
) => {
  const losses: MappingLoss[] = Object.keys(context)
    .filter((key) => key in properties)
    .map((key) => ({ path: `context.${key}`, reason: "omitted" }));

  return { properties: { ...context, ...properties }, losses };
};

export const pulse = ({
  sdk,
}: {
  sdk: PulseLike;
}): AnalyticsAdapter<PulseLike> => ({
  name: "pulse",
  open: () => {
    if (!sdk.isLoaded()) {
      throw new TraceError({
        code: "NOT_INITIALIZED",
        message: "Pulse is not loaded. Call pulse.init before trace.start().",
      });
    }

    return {
      native: sdk,
      track: (event) => {
        const { properties, losses } = mergeContext(
          event.properties,
          event.context,
        );

        const accepted = sdk.capture(event.name, properties, {
          uuid: event.id,
          timestamp: event.timestamp,
        });

        if (!accepted) {
          return { status: "dropped", reason: "provider-filtered", losses };
        }

        return { status: "submitted", evidence: "sdk-call-returned", losses };
      },
      identify: ({ user }) => {
        sdk.identify(user.id);
      },
      traits: ({ set, remove }) => {
        sdk.setUserProperties(set, remove);
      },
      reset: () => {
        sdk.reset();
      },
      collection: (enabled) => {
        if (!enabled) {
          sdk.optOut();
          return;
        }

        sdk.optIn();
      },
    };
  },
});
```

An adapter is a `name` and an `open` function. Trace calls `open` once at `trace.start()` and again only after it failed; the session it returns is the provider handle as `native`, `track`, and only the optional methods the provider can honor. Trace calls `dispose` once, when there is one, and nothing on a session after that. This session has no `group`, because Pulse has no groups, and no `flush`, because it exposes no queue.

## Core Patterns

### Keep the factory cold and take the SDK

The factory reads nothing, opens nothing and sends nothing, so it may run at module scope on a server. Take the SDK the application initialized as `sdk`, typed structurally as `<Name>Like` with only what the adapter calls; never import the provider at runtime, and never initialize or close it. A typecheck-only `pulse.contracts.ts` that assigns the real SDK type to `PulseLike` makes an SDK upgrade that breaks the shape fail the build. `open` succeeds or throws `TraceError` before it changes anything: `NOT_INITIALIZED` when the SDK is not set up, `UNSUPPORTED` when it is configured in a way the adapter cannot honor. Meanwhile events wait in the buffer, and the next `trace.start()` tries again.

### Answer what happened; never throw from `track`

| Answer          | When                                                                                                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `submitted`     | The SDK took it: state the evidence, list what could not be represented as `losses`, add the provider's `event: { id }` if it gives one                                 |
| `dropped`       | `provider-filtered`: the SDK says its own filter or opt-out discarded it                                                                                                |
| `skipped`       | `unsupported` (no notion of this event), `auth-subject-mismatch` (an awaited account check failed), `unidentified` (a server adapter has neither user nor anonymous id) |
| `failed`        | The attempt failed; `error` is what the SDK threw, rejected with or answered, or `TraceError` `DELIVERY_FAILED` when the SDK swallowed its error                        |
| `indeterminate` | `ambiguous`: you cannot tell whether it went out                                                                                                                        |

A thrown error is contained and becomes `failed`, but a returned result says more. An answer the contract does not allow, such as an unknown status, fails as `INVALID_ANSWER`. Evidence is the weakest the SDK proves: `sdk-call-returned` that the call returned, `sdk-callback-completed` that its callback said it finished, `backend-acknowledged` that a backend answered for this event. Never wait past the timeout for a stronger one.

### Map an event without losing anything quietly

- Pass `event.id` as the provider's dedup id and `event.timestamp` as its event time wherever it takes them; where it cannot keep the time, add `{ path: "timestamp", reason: "unsupported" }`.
- Context goes under the properties, properties winning; a shadowed context key is an `omitted` loss.
- Losses follow the event's shape: the name, then properties, then context, then the rest. The core adds its own sanitizer losses; list only the provider's.
- Never write an event's data to provider globals such as super properties or a global tag from `track`.
- Enforce every documented limit you can check locally, in the provider's own unit: report `truncated` where the provider cuts, and cut yourself only where a loss can name the path.

### Implement identity methods only for what the provider does

| Provider kind                             | Session methods                                                                                                                  |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Browser or mobile SDK with a current user | `identify`, `traits`, `group`, `reset`, each switching the SDK's own state                                                       |
| Server SDK, user named per call           | No `identify` or `reset`; `traits` and `group` update the profile of the `user` the update names; `track` reads `event.identity` |
| No identity, such as a beacon             | None; `track` reads `event.identity` if it sends a user                                                                          |

An identity method that cannot do one particular update throws `TraceError` `UNSUPPORTED`, which counts as done. A session whose SDK cannot reset at all omits `reset`, because a reset that throws leaves the applied state unknown, and the conformance suite fails a `reset` that throws `UNSUPPORTED`. When sending an identity the provider refuses would file events under someone else's history, throw `DELIVERY_FAILED` instead, so that user's events are skipped as `identity-failed`.

### Read time and the account from the context

```ts
import type { AnalyticsAdapter } from "@priemskiyyy/trace";

type LedgerLike = {
  token: () => Promise<string>;
  send: (body: string, token: string) => Promise<void>;
};

export const ledger = ({
  sdk,
}: {
  sdk: LedgerLike;
}): AnalyticsAdapter<LedgerLike> => ({
  name: "ledger",
  open: () => ({
    native: sdk,
    track: async (event, context) => {
      const token = await sdk.token();

      if (context.currentGeneration() !== event.identity.generation) {
        return { status: "skipped", reason: "auth-subject-mismatch" };
      }

      await sdk.send(
        JSON.stringify({ ...event, sentAt: context.now() }),
        token,
      );

      return { status: "submitted", evidence: "backend-acknowledged" };
    },
  }),
});
```

`context.now()` is the Trace's clock, the one the event was stamped with and the one a test injects. `context.signal` aborts when the Trace gives up on the call. After awaiting anything account-dependent, compare `context.currentGeneration()` with `event.identity.generation`.

### Offer `collection` only for a reversible switch

`collection(enabled)` turns the provider's own collection off and on as consent changes. Implement it only when the switch is reversible and destroys nothing; an opt-out that deletes a profile or cannot be turned back on is left out, and the README says why.

### Pass the conformance suite

```ts
// src/pulse.test.ts
import { testAnalyticsAdapter } from "@priemskiyyy/trace/testing";
import { pulse } from "src/pulse";

testAnalyticsAdapter({
  name: "pulse",
  createAdapter: () =>
    pulse({
      sdk: {
        isLoaded: () => true,
        capture: () => true,
        identify: () => {},
        setUserProperties: () => {},
        reset: () => {},
        optOut: () => {},
        optIn: () => {},
      },
    }),
});
```

`testAnalyticsAdapter` registers a vitest `describe` block over fixtures a real Trace builds: the adapter names itself and opens on demand, keeps its native handle, answers an event without throwing or changing it, answers `submitted` with one of the three evidence values, completes or refuses `identify`, `traits` and `group`, always completes a present `reset`, toggles `collection` both ways, answers `flush` with `flushed`, `timeout` or `failed`, completes `dispose`, and opens independent sessions. It cannot check coldness, your field mapping or the provider's real evidence: test those against a fake modeled on a named SDK version.

## Common Mistakes

### HIGH: Throwing from `track` instead of answering

Wrong:

```ts
import type { AnalyticsAdapter } from "@priemskiyyy/trace";
import type { PulseLike } from "src/pulse";

export const pulse = ({
  sdk,
}: {
  sdk: PulseLike;
}): AnalyticsAdapter<PulseLike> => ({
  name: "pulse",
  open: () => ({
    native: sdk,
    track: (event) => {
      const options = { uuid: event.id, timestamp: event.timestamp };

      if (!sdk.capture(event.name, event.properties, options)) {
        throw new Error("Pulse dropped the event");
      }

      return { status: "submitted", evidence: "sdk-call-returned" };
    },
  }),
});
```

Correct: answer `{ status: "dropped", reason: "provider-filtered" }` when the SDK's filter or opt-out discarded the event, and `failed` with `TraceError` `DELIVERY_FAILED` when it swallowed an error. A throw turns a provider decision into a failure on every receipt. Source: docs/writing-an-adapter.md#the-rules.

### HIGH: A `reset` that throws `UNSUPPORTED`

Wrong: `reset: () => { throw new TraceError({ code: "UNSUPPORTED", message: "..." }) }`. Correct: leave `reset` out. A failed reset leaves the provider's identity unknown, so Trace skips that user's events as `identity-failed`, and the conformance suite fails the adapter outright. Source: src/types/AnalyticsSession.ts.

### HIGH: Importing or initializing the SDK in the adapter

`import posthog from "posthog-js"` and `posthog.init(...)` inside the factory make the adapter warm: it loads and configures the SDK at import, on the server too, and fights the application's own setup. Take the initialized SDK as `sdk` and check it in `open`. Source: docs/writing-an-adapter.md#the-rules.

### HIGH: Claiming evidence the SDK does not prove

Answering `backend-acknowledged` because `capture` returned, or waiting on a flush to claim it, misreports every receipt. A call that returned is `sdk-call-returned`; only a backend's answer for this event is `backend-acknowledged`. Source: src/types/TrackEvidence.ts.

### MEDIUM: Session identity on a per-call provider

Giving a server adapter `identify` and `reset` that store a "current user" mixes concurrent requests. Read the user from `event.identity` in `track`, and let `traits` and `group` name their own `user`. Source: docs/writing-an-adapter.md#the-rules.

### MEDIUM: Reading `Date.now()` in the adapter

An age rule or a sent-at time on the wall clock disagrees with the event's own timestamp and ignores a test's clock. Use `context.now()`. Source: src/types/TrackContext.ts.

### MEDIUM: Registering event data as provider globals

A super property or global tag set from `track` leaks into the provider's own later events and outlives the user. Carry the data on the one call, or report it as a loss. Source: docs/writing-an-adapter.md#the-rules.

## Completion

- `testAnalyticsAdapter` passes for the adapter over a fake SDK.
- Constructing the adapter at module scope touches no SDK and no global.
- Every `submitted` answer names evidence the SDK proves and lists the losses for what it could not carry.
- The session has no method its provider cannot honor, and no `reset` that can throw `UNSUPPORTED`.
