# Receipts and outcomes

A receipt is `dropped` at once, or `pending` and then `settled` exactly once. `settled` never rejects: a provider failure is an outcome, not an exception.

## Read one destination's outcome

<!-- snippet: check -->

```ts no-check
import { trace } from "src/trace";

const assertNever = (value: never): never => {
  throw new Error(`Unhandled: ${JSON.stringify(value)}`);
};

export const logOutcome = async (query: string) => {
  const status = await trace.track("Search Performed", { query }).settled;

  if (status.state === "dropped") {
    console.warn("Dropped", status.reason);

    return;
  }

  if (status.state === "pending") {
    return;
  }

  const outcome = status.outcomes.backend;

  if (outcome === undefined) {
    console.info("Not handed to backend");

    return;
  }

  if (outcome.status === "submitted") {
    console.log(outcome.evidence, outcome.event?.id, outcome.losses);

    return;
  }

  if (outcome.status === "dropped") {
    console.warn("Not sent", outcome.reason);

    return;
  }

  if (outcome.status === "skipped") {
    console.warn("Skipped", outcome.reason);

    return;
  }

  if (outcome.status === "failed") {
    console.error("Failed", outcome.error);

    return;
  }

  if (outcome.status === "indeterminate") {
    console.warn("May have arrived, so never track it again", outcome.reason);

    return;
  }

  assertNever(outcome);
};
```

- `settled` resolves only `dropped` or `settled`. The `pending` check narrows the type.
- A destination has no slot when consent had closed it at acceptance, or when the event was not routed to it.
- `assertNever` makes a status added later a type error instead of a silent fallthrough.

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

Each outcome has a status:

- `submitted`: the destination took it, as far as `evidence` goes.
- `dropped`: Trace or the provider decided not to send it.
- `skipped`: this destination could not take this event.
- `failed`: the attempt failed, and `error` holds why.
- `indeterminate`: it may or may not have arrived. Do not retry it blindly.

| Status → reason                       | When                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `submitted`, no reason                | The destination took it                                                                                |
| `dropped` for `consent`               | A purpose the destination needs was revoked before the hand-off                                        |
| `dropped` for `buffer-overflow`       | The buffer was full, and this was its oldest event                                                     |
| `dropped` for `buffer-expired`        | It waited longer than `buffer.maxAge` for the destination                                              |
| `dropped` for `identity-changed`      | The user switched or signed out while it waited, so it is not sent under the next user                 |
| `dropped` for `disposed`              | The Trace was disposed while the event was still buffered                                              |
| `dropped` for `provider-filtered`     | The provider declined it, such as an opted-out SDK or a filter hook; its `losses` say what did not fit |
| `skipped` for `start-failed`          | The destination's start failed, and the event outlived `buffer.maxAge` waiting for a retry             |
| `skipped` for `identity-failed`       | An identity step it needed failed, and sending it could file it under the wrong user                   |
| `skipped` for `auth-subject-mismatch` | The adapter waited for something account-dependent and the user changed meanwhile                      |
| `skipped` for `unidentified`          | A server adapter had neither a user nor an anonymous id to send it under                               |
| `skipped` for `unsupported`           | The provider has no notion of this event, such as one named like PostHog's own `$identify`             |
| `failed`, no reason                   | The attempt failed; `error` holds why                                                                  |
| `indeterminate` for `timeout`         | The provider did not answer within `timeout`                                                           |
| `indeterminate` for `disposed`        | The Trace was disposed while the event was in flight, and its signal was aborted                       |
| `indeterminate` for `ambiguous`       | The adapter cannot tell whether its provider took it                                                   |

A `failed` outcome's `error` is exactly what the adapter threw, rejected with or answered. Two `TraceError` codes come from the adapter's own judgment:

- `DELIVERY_FAILED`: the adapter knows the call failed though nothing threw. Examples are an SDK that swallowed its own error, or a user id the adapter refused so two users would not share one identity.
- `INVALID_ANSWER`: the adapter answered something its contract does not allow.

## Evidence

| Evidence                 | What it proves                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `sdk-call-returned`      | The SDK call returned without throwing. Nothing more                                                       |
| `sdk-callback-completed` | The SDK's own callback said it finished, which it also says for an event the provider dropped              |
| `backend-acknowledged`   | A backend answered for this event: the HTTP adapter once your `request` resolves, and Mixpanel on a server |

The `event` of a `submitted` outcome is the provider's reference, or `null`. Examples are the uuid posthog-js answers or the id your backend returned. It is not proof of delivery.

## Losses

A `submitted` outcome carries `losses`, and so does a `dropped: provider-filtered` one. Each loss is `{ path, reason }`. Trace's own losses come first, then the adapter's. Within each, they follow the order of the event: name, properties, context, then the rest, such as `timestamp`.

| Reason        | Meaning                                                                                |
| ------------- | -------------------------------------------------------------------------------------- |
| `redacted`    | `redact` removed it                                                                    |
| `truncated`   | A limit cut it, Trace's own or the provider's                                          |
| `invalid`     | It breaks a rule, Trace's own or one the provider documents, and was left out          |
| `unsupported` | The provider has no notion of it, such as a nested value                               |
| `omitted`     | Left out because it would change the provider's own behavior, or a property shadows it |
| `coerced`     | Converted to a type the provider takes, such as a `Date` to a string                   |

A loss of a trait or a group trait rides on every event that trait would have ridden on. It stops when a later update of that trait carries no loss, the trait is removed or the user changes. Each part of an event lists at most `privacy.limits.breadth` losses, 50 by default. One `truncated` loss at that part stands for the rest.
