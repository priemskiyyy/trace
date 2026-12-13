# Receipts and outcomes

A receipt is `dropped` at once, or `pending` and then `settled` exactly once. `settled` never rejects: a provider failure is an outcome, not an exception.

```ts
import { trace } from "src/trace";

export const logOutcome = async (query: string) => {
  const status = await trace.track("Search Performed", { query }).settled;

  if (status.state === "dropped") {
    console.warn("Dropped", status.reason);

    return;
  }

  if (status.state !== "settled") {
    return;
  }

  const outcome = status.outcomes.backend;

  if (outcome?.status === "submitted") {
    console.log(outcome.evidence, outcome.event?.id, outcome.losses);
  }
};
```

## Why a whole event is dropped

| Reason             | Why                                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| `invalid`          | Its declaration refused its properties (listed in `issues`), or its name or options could not be used |
| `sanitizer-failed` | `redact` threw, or its scope's context could not be prepared                                          |
| `consent`          | Consent closed every destination it could reach                                                       |
| `not-routed`       | Routing selected no destination, or a `defaults.to` function or the event's `to` failed               |
| `reentrant`        | Tracked synchronously from inside an adapter's call, an `events` listener or a diagnostics listener   |
| `disposed`         | The Trace was disposed                                                                                |

## One destination's outcome

| Status          | Meaning                                              | Reasons                                                                                             |
| --------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `submitted`     | The destination took it, as far as `evidence` goes   |                                                                                                     |
| `dropped`       | Trace or the provider decided not to send it         | `consent`, `buffer-overflow`, `buffer-expired`, `identity-changed`, `disposed`, `provider-filtered` |
| `skipped`       | This destination could not take this event           | `start-failed`, `identity-failed`, `auth-subject-mismatch`, `unidentified`, `unsupported`           |
| `failed`        | The attempt failed; `error` holds why                |                                                                                                     |
| `indeterminate` | It may or may not have arrived: do not retry blindly | `timeout`, `disposed`, `ambiguous`                                                                  |

| Reason                  | When                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| `consent`               | A purpose the destination needs was revoked before the hand-off                                        |
| `buffer-overflow`       | The buffer was full, and this was its oldest event                                                     |
| `buffer-expired`        | It waited longer than `buffer.maxAge` for the destination                                              |
| `identity-changed`      | The user switched or signed out while it waited, so it is not sent under the next user                 |
| `provider-filtered`     | The provider declined it, such as an opted-out SDK or a filter hook; its `losses` say what did not fit |
| `start-failed`          | The destination's start failed, and the event outlived `buffer.maxAge` waiting for a retry             |
| `identity-failed`       | An identity step it needed failed, and sending it could file it under the wrong user                   |
| `auth-subject-mismatch` | The adapter waited for something account-dependent and the user changed meanwhile                      |
| `unidentified`          | A server adapter had neither a user nor an anonymous id to send it under                               |
| `unsupported`           | The provider has no notion of this event, such as one named like PostHog's own `$identify`             |
| `timeout`               | The provider did not answer within `timeout`                                                           |
| `ambiguous`             | The adapter cannot tell whether its provider took it                                                   |

A `failed` outcome's `error` is exactly what the adapter threw, rejected with or answered. `TraceError` `DELIVERY_FAILED` means the adapter knows the call failed though nothing threw, such as an SDK that swallowed its own error or a user id the adapter refused so two users would not share one identity; `INVALID_ANSWER` means the adapter answered something its contract does not allow.

## Evidence

| Evidence                 | What it proves                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `sdk-call-returned`      | The SDK call returned without throwing. Nothing more                                                       |
| `sdk-callback-completed` | The SDK's own callback said it finished, which it also says for an event the provider dropped              |
| `backend-acknowledged`   | A backend answered for this event: the HTTP adapter once your `request` resolves, and Mixpanel on a server |

`event` on a `submitted` outcome is the provider's reference, such as the uuid posthog-js answers or the id your backend returned, or `null`. It is not proof of delivery.

## Losses

`submitted` outcomes and `dropped: provider-filtered` ones carry `losses`, each `{ path, reason }`: Trace's own first, then the adapter's, in the order of the event (name, properties, context, then the rest, such as `timestamp`).

| Reason        | Meaning                                                                                |
| ------------- | -------------------------------------------------------------------------------------- |
| `redacted`    | `redact` removed it                                                                    |
| `truncated`   | A limit cut it, Trace's own or the provider's                                          |
| `invalid`     | It breaks a rule, Trace's own or one the provider documents, and was left out          |
| `unsupported` | The provider has no notion of it, such as a nested value                               |
| `omitted`     | Left out because it would change the provider's own behavior, or a property shadows it |
| `coerced`     | Converted to a type the provider takes, such as a `Date` to a string                   |

A loss of a trait or a group trait rides on every event that trait would have ridden on, until a later update of that trait carries no loss, the trait is removed or the user changes. Each part of an event lists at most `privacy.limits.breadth` losses (50), and one `truncated` loss at that part stands for the rest.
