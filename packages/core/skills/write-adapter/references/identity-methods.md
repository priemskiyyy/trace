# Identity methods

Implement an identity method only for what the provider does. Trace plans each identity step, then calls the matching session method.

## Choose the session methods

| Provider kind                             | Session methods                                                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Browser or mobile SDK with a current user | identify, traits, group and reset, each switching the SDK's own state                                                |
| Server SDK, user named per call           | No identify or reset. Traits and group update the profile of the user the update names. Track reads `event.identity` |
| No identity, such as a beacon             | None. Track reads `event.identity` if it sends a user                                                                |

- An identity method that cannot do one particular update throws `TraceError` `UNSUPPORTED`, which counts as done.
- A session whose SDK cannot reset at all omits `reset`, because a reset that throws leaves the applied state unknown.
- `heldUser` answers the id of the user the SDK still holds from an earlier launch, or `null`. Add it only where a public getter tells a signed-in user from an anonymous id for certain, because with `heldUser: "reset"` a wrong answer resets a returning visitor. Declare the getter optional on `<Name>Like`. Where the SDK cannot say it, leave the member out and say so in the README.
- When sending an identity the provider refuses would file events under someone else's history, throw `DELIVERY_FAILED` instead. Trace then skips that user's events as `identity-failed`.

## Common Mistakes

### HIGH: A `reset` that throws `UNSUPPORTED`

Wrong:

```ts
import type { AnalyticsAdapter, TrackedEvent } from "@priemskiyyy/trace";
import { TraceError } from "@priemskiyyy/trace";

type SignalLike = {
  send: (event: TrackedEvent) => void;
  setUser: (id: string) => void;
};

export const signal = ({
  sdk,
}: {
  sdk: SignalLike;
}): AnalyticsAdapter<SignalLike> => ({
  name: "signal",
  open: () => ({
    native: sdk,
    track: (event) => {
      sdk.send(event);

      return { status: "submitted", evidence: "sdk-call-returned" };
    },
    identify: ({ user }) => {
      sdk.setUser(user.id);
    },
    reset: () => {
      throw new TraceError({
        code: "UNSUPPORTED",
        message: "Signal cannot forget its user.",
      });
    },
  }),
});
```

Correct:

```ts
import type { AnalyticsAdapter, TrackedEvent } from "@priemskiyyy/trace";

type SignalLike = {
  send: (event: TrackedEvent) => void;
  setUser: (id: string) => void;
};

export const signal = ({
  sdk,
}: {
  sdk: SignalLike;
}): AnalyticsAdapter<SignalLike> => ({
  name: "signal",
  open: () => ({
    native: sdk,
    track: (event) => {
      sdk.send(event);

      return { status: "submitted", evidence: "sdk-call-returned" };
    },
    identify: ({ user }) => {
      sdk.setUser(user.id);
    },
  }),
});
```

A failed reset leaves the provider's identity unknown, so Trace skips that user's events as `identity-failed`. The conformance suite fails the adapter outright. Source: src/types/AnalyticsSession.ts.

### MEDIUM: Session identity on a per-call provider

A server adapter whose `identify` and `reset` store a "current user" mixes concurrent requests. Read the user from `event.identity` in `track`, and let `traits` and `group` name their own `user`. Source: docs/writing-an-adapter.md#the-rules.
