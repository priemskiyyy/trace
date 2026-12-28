---
name: write-adapter
description: "Use when writing a Trace adapter with `@priemskiyyy/trace` for an analytics provider that has no package, or for a custom destination: wrapping the SDK the app initialized, answering what happened to each event instead of throwing, reporting evidence and losses, choosing which identity, consent and flush methods to implement, reading time and the signed-in account from the track context, and passing the conformance suite. Not for sending events to your own endpoint (http-adapter)."
metadata:
  purpose: "Teach the adapter contract: an adapter maps one sanitized event onto one provider and owns no policy, answers what happened instead of throwing, claims only the evidence its SDK proves, implements only the methods its provider can honor, and passes the shared conformance suite."
  type: core
  library: "@priemskiyyy/trace"
  library_version: "0.1.2"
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

Read trace-runtime first. An adapter maps one sanitized event onto one provider and nothing more. Validation, redaction, identity planning, consent, buffering and deadlines all happen before Trace calls it, and the core never branches on an adapter's name.

Before writing one, check for a package. Trace ships adapters for PostHog, Amplitude, Ampli, Mixpanel, Segment, RudderStack, Google Analytics, Firebase, Heap, Plausible, Umami, Fathom and Vercel. It also ships server and React Native variants, a console adapter and a generic HTTP adapter.

## Rules

- Keep the factory cold: take the SDK the app initialized as `sdk`, typed structurally, and never import or initialize the provider (Keep the factory cold and take the SDK).
- Answer every event from `track` with a result, and never throw for a provider decision (Answer what happened instead of throwing).
- Claim only the evidence the SDK proves, and list everything the provider could not carry as a loss (Map an event without losing anything quietly).
- Implement only the session methods the provider can honor, and leave out a `reset` it cannot do (Implement identity methods only for what the provider does).
- Read time from `context.now()`, and recheck the identity generation after any await (Read time and the account from the context).
- Pass `testAnalyticsAdapter` over a fake SDK (Pass the conformance suite).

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

An adapter is a `name` and an `open` function. Trace calls `open` once at `trace.start()`, and again only after it failed. The session `open` returns holds the provider handle as `native`, a `track` method, and only the optional methods the provider can honor. Trace calls `dispose` once, when the session has one, and calls nothing on a session after that. This session has no `group`, because Pulse has no groups, and no `flush`, because Pulse exposes no queue.

## Core Patterns

### Keep the factory cold and take the SDK

Use it for every adapter factory, as `pulse` in Setup does.

- The factory reads nothing, opens nothing and sends nothing, so it may run at module scope on a server.
- Take the SDK the app initialized as `sdk`, typed structurally as `<Name>Like` with only what the adapter calls. Never import the provider at runtime, and never initialize or close it.
- A typecheck-only `pulse.contracts.ts` that assigns the real SDK type to `PulseLike` makes an SDK upgrade that breaks the shape fail the build.
- `open` succeeds, or throws `TraceError` before it changes anything: `NOT_INITIALIZED` when the SDK is not set up, and `UNSUPPORTED` when it is configured in a way the adapter cannot honor. Meanwhile events wait in the buffer, and the next `trace.start()` tries again.

### Answer what happened instead of throwing

Use it for every answer `track` returns, as the `track` in Setup does.

| Answer          | Reason                  | When                                                                                                                                                       |
| --------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `submitted`     | None                    | The SDK took the event. State the evidence, list what the provider could not represent as losses, and add the provider's `event: { id }` when it gives one |
| `dropped`       | `provider-filtered`     | The SDK says its own filter or opt-out discarded the event                                                                                                 |
| `skipped`       | `unsupported`           | The provider has no notion of this event                                                                                                                   |
| `skipped`       | `auth-subject-mismatch` | An awaited account check failed                                                                                                                            |
| `skipped`       | `unidentified`          | A server adapter has neither a user nor an anonymous id                                                                                                    |
| `failed`        | None, with `error`      | The attempt failed. The error is what the SDK threw, rejected with or answered, or `TraceError` `DELIVERY_FAILED` when the SDK swallowed its error         |
| `indeterminate` | `ambiguous`             | You cannot tell whether the event went out                                                                                                                 |

| Evidence                 | What the SDK proved               |
| ------------------------ | --------------------------------- |
| `sdk-call-returned`      | The call returned                 |
| `sdk-callback-completed` | Its callback said it finished     |
| `backend-acknowledged`   | A backend answered for this event |

- A thrown error is contained and becomes `failed`, but a returned result says more.
- An answer the contract does not allow, such as an unknown status, fails as `INVALID_ANSWER`.
- Evidence is the weakest the SDK proves. Never wait past the timeout for a stronger one.

### Map an event without losing anything quietly

Use it when you turn the frozen event into the provider's call, as `mergeContext` in Setup does.

- Pass `event.id` as the provider's dedup id and `event.timestamp` as its event time wherever it takes them. Where it cannot keep the time, add `{ path: "timestamp", reason: "unsupported" }`.
- Context goes under the properties, and properties win. A shadowed context key is an `omitted` loss.
- Losses follow the event's shape: the name, then properties, then context, then the rest. The core adds its own sanitizer losses, so list only the provider's.
- Enforce every documented limit you can check locally, in the provider's own unit. Report `truncated` where the provider cuts, and cut yourself only where a loss can name the path.

### Implement identity methods only for what the provider does

Use it to decide which of identify, traits, group and reset the session offers. Read [identity methods](references/identity-methods.md) when the provider has users, profiles or groups: it maps each provider kind to its session methods and shows the `reset` mistake that fails the conformance suite.

### Read time and the account from the context

Use it when `track` stamps a time or awaits anything that depends on the signed-in account.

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

- `context.now()` is the Trace's clock: the one the event was stamped with, and the one a test injects.
- `context.signal` aborts when the Trace gives up on the call. After an await, hand nothing to the provider once it aborted, and answer `indeterminate`: Trace may already be at the next person.
- After awaiting anything account-dependent, compare the current identity generation, `context.currentGeneration()`, with the event's `event.identity.generation`.

### Offer `collection` only for a reversible switch

Use it when the provider has its own opt-out, as the `collection` in Setup does.

- `collection(enabled)` turns the provider's own collection off and on as consent changes.
- Implement it only when the switch is reversible and destroys nothing.
- Trace calls it when the destination opens and when consent changes, and not after a `reset`. When the provider's reset forgets its opt-in or opt-out, remember the last `collection` and apply it again at the end of `reset`.
- Leave out an opt-out that deletes a profile or cannot be turned back on, and say why in the README.

### Pass the conformance suite

Use it as the adapter's first test file.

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

- `testAnalyticsAdapter` from `@priemskiyyy/trace/testing` registers a vitest `describe` block over fixtures a real Trace builds. It checks that the adapter:
  - names itself, opens on demand and keeps its native handle;
  - answers an event without throwing or changing it;
  - answers `submitted` with one of the three evidence values;
  - completes or refuses identify, traits and group, and always completes a present `reset`;
  - names in `heldUser`, where present, the user an `identify` completed for, and nobody before it or after a `reset`;
  - toggles `collection` both ways;
  - answers a flush with `flushed`, `timeout` or `failed`;
  - completes `dispose`;
  - opens independent sessions.
- It cannot check coldness, your field mapping or the provider's real evidence. Test those against a fake modeled on a named SDK version.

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

Correct:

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
        return { status: "dropped", reason: "provider-filtered" };
      }

      return { status: "submitted", evidence: "sdk-call-returned" };
    },
  }),
});
```

A throw turns a provider decision into a failure on every receipt. Answer `dropped` when the SDK's filter or opt-out discarded the event. Answer `failed` with `TraceError` `DELIVERY_FAILED` when the SDK swallowed an error. Source: docs/writing-an-adapter.md#the-rules.

### HIGH: Importing or initializing the SDK in the adapter

Wrong:

```ts
import type { AnalyticsAdapter, MappingLoss } from "@priemskiyyy/trace";
import posthogJs from "posthog-js";

export const posthog = ({
  apiKey,
}: {
  apiKey: string;
}): AnalyticsAdapter<typeof posthogJs> => {
  posthogJs.init(apiKey);

  return {
    name: "posthog",
    open: () => ({
      native: posthogJs,
      track: (event) => {
        const losses: MappingLoss[] = Object.keys(event.context)
          .filter((key) => key in event.properties)
          .map((key) => ({ path: `context.${key}`, reason: "omitted" }));

        const result = posthogJs.capture(
          event.name,
          { ...event.context, ...event.properties },
          { uuid: event.id, timestamp: new Date(event.timestamp) },
        );

        if (result === undefined) {
          return { status: "dropped", reason: "provider-filtered", losses };
        }

        return { status: "submitted", evidence: "sdk-call-returned", losses };
      },
    }),
  };
};
```

Correct:

```ts
import type { AnalyticsAdapter, MappingLoss } from "@priemskiyyy/trace";
import { TraceError } from "@priemskiyyy/trace";

type PostHogLike = {
  __loaded: boolean;
  capture: (
    name: string,
    properties: Record<string, unknown>,
    options: { uuid: string; timestamp: Date },
  ) => object | undefined;
};

export const posthog = ({
  sdk,
}: {
  sdk: PostHogLike;
}): AnalyticsAdapter<PostHogLike> => ({
  name: "posthog",
  open: () => {
    if (!sdk.__loaded) {
      throw new TraceError({
        code: "NOT_INITIALIZED",
        message:
          "PostHog is not loaded. Call posthog.init before trace.start().",
      });
    }

    return {
      native: sdk,
      track: (event) => {
        const losses: MappingLoss[] = Object.keys(event.context)
          .filter((key) => key in event.properties)
          .map((key) => ({ path: `context.${key}`, reason: "omitted" }));

        const result = sdk.capture(
          event.name,
          { ...event.context, ...event.properties },
          { uuid: event.id, timestamp: new Date(event.timestamp) },
        );

        if (result === undefined) {
          return { status: "dropped", reason: "provider-filtered", losses };
        }

        return { status: "submitted", evidence: "sdk-call-returned", losses };
      },
    };
  },
});
```

The Wrong factory is warm: it loads and configures the SDK at import, on the server too, and fights the app's own setup. Take the initialized SDK as `sdk` and check it in `open`. Source: docs/writing-an-adapter.md#the-rules.

### HIGH: Claiming evidence the SDK does not prove

Wrong:

```ts
import type { AnalyticsAdapter, TrackedEvent } from "@priemskiyyy/trace";

type BeamLike = {
  capture: (event: TrackedEvent) => void;
  flush: () => Promise<void>;
};

export const beam = ({
  sdk,
}: {
  sdk: BeamLike;
}): AnalyticsAdapter<BeamLike> => ({
  name: "beam",
  open: () => ({
    native: sdk,
    track: async (event) => {
      sdk.capture(event);
      await sdk.flush();

      return { status: "submitted", evidence: "backend-acknowledged" };
    },
  }),
});
```

Correct:

```ts
import type { AnalyticsAdapter, TrackedEvent } from "@priemskiyyy/trace";

type BeamLike = {
  capture: (event: TrackedEvent) => void;
  flush: () => Promise<void>;
};

export const beam = ({
  sdk,
}: {
  sdk: BeamLike;
}): AnalyticsAdapter<BeamLike> => ({
  name: "beam",
  open: () => ({
    native: sdk,
    track: (event) => {
      sdk.capture(event);

      return { status: "submitted", evidence: "sdk-call-returned" };
    },
    flush: async () => {
      await sdk.flush();

      return { status: "flushed" };
    },
  }),
});
```

A returned call or a finished flush is not a backend's answer for this event, so `backend-acknowledged` misreports every receipt. A call that returned is `sdk-call-returned`. Source: src/types/TrackEvidence.ts.

### MEDIUM: Reading `Date.now()` in the adapter

An age rule or a sent-at time on the wall clock disagrees with the event's own timestamp and ignores a test's clock. Use `context.now()`. Source: src/types/TrackContext.ts.

### MEDIUM: Registering event data as provider globals

Never write an event's data from `track` to provider globals, such as a super property or a global tag. It leaks into the provider's own later events and outlives the user. Carry the data on the one call, or report it as a loss. Source: docs/writing-an-adapter.md#the-rules.

## Completion

- Run the adapter's test file with vitest. `testAnalyticsAdapter` must pass over a fake SDK; when a case fails, fix the method it names instead of skipping the case.
- Import the adapter module in a test without initializing the SDK. Constructing the adapter at module scope must touch no SDK and no global; move anything it touches into `open`.
- Search the adapter for `evidence:`. Each `submitted` answer must name evidence the SDK proves and list the losses for what it could not carry; downgrade any stronger claim to `sdk-call-returned`.
- Read the session object. It must have no method its provider cannot honor, and no `reset` that can throw `UNSUPPORTED`; delete any such method.

## References

- Read [identity methods](references/identity-methods.md) when the provider has users, profiles or groups, or when you decide whether the session offers `reset`.
