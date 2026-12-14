---
name: http-adapter
description: "Use when sending Trace (@priemskiyyy/trace) events to your own backend or collector with `@priemskiyyy/trace-http`: writing the request function over fetch or your API client, failing it when the backend refuses an event, returning the backend's id, idempotency keys, timeouts and aborts, what the endpoint must answer, keeping events with the signed-in account, and adding retries or batching. Not for writing an adapter for a third-party provider (write-adapter)."
metadata:
  purpose: "Teach the HTTP adapter's contract: request resolves only once the backend accepted the event and throws otherwise, because its answer is the backend-acknowledged evidence on every receipt; it passes signal and the event id, and leaves retries and batching to the application's client."
  type: core
  library: "@priemskiyyy/trace-http"
  library_version: "0.1.1"
sources:
  - src/http.ts
  - src/types/HttpAdapterOptions.ts
  - src/types/HttpRequest.ts
  - src/types/HttpAcknowledgement.ts
  - priemskiyyy/trace:docs/http-backend.md
requires:
  - "@priemskiyyy/trace#trace-runtime"
---

# Sending events to your backend

Read `@priemskiyyy/trace#trace-runtime` first: this skill builds on it.

## Rules

- Resolve `request` only once the backend accepted the event, and throw on any other answer (Setup).
- Pass `signal` to your client, and send `event.id` as the idempotency key (Setup).
- Resolve with `{ id }` only when a schema confirms the backend's answer (Resolve once the backend accepted the event, with its id).
- Answer `2xx` from the endpoint only once the event is safe, and answer a repeated key with its first result (Resolve once the backend accepted the event, with its id).
- Compare `event.identity.user` with your session when `request` awaits something account-dependent (Keep events with their account).
- Retry and batch inside your own client, well inside the Trace's `timeout` (Setup).

## Setup

```ts
// src/trace.ts
import { Trace } from "@priemskiyyy/trace";
import { http } from "@priemskiyyy/trace-http";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: {
    backend: http({
      request: async ({ event, signal }) => {
        const response = await fetch("/api/events", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": event.id,
          },
          body: JSON.stringify(event),
          signal,
          keepalive: true,
        });

        if (!response.ok) {
          throw new Error(`The events endpoint answered ${response.status}.`);
        }
      },
    }),
  },
});
```

`@priemskiyyy/trace-http` sends each event through a `request` function you write over your own client. It is the only built-in adapter whose evidence rests on your server's answer: when `request` resolves, the outcome is `submitted` with `backend-acknowledged`.

`request` receives `{ event, signal }`:

- `event` is the frozen, sanitized event every destination receives, with its id, name, properties, context, identity and timestamp. It travels whole, so the only losses on the receipt are what Trace's own sanitizer removed.
- `signal` is an `AbortSignal`.

The adapter is cold and its `open` never fails, so the destination is `ready` as soon as the Trace starts. `trace.destination("backend").native` is your `request` function.

The adapter has no retry, no queue, no batching, no offline storage and no flush. Build what you need into your own client:

| You need                         | Do this                                                                                                               |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Retries                          | Retry inside your client, where the idempotency key makes a retry safe.                                               |
| Batching                         | Collect events inside `request` and resolve each once its batch is accepted, keeping the window well under `timeout`. |
| A queue or offline storage       | Build it into your client; the adapter keeps neither.                                                                 |
| Flush                            | Nothing to do: `trace.flush()` waits for requests in flight and answers `unsupported` for this destination.           |
| An anonymous visitor on a server | Add your own visitor id inside `request`: the adapter has no notion of an anonymous visitor.                          |

## Core Patterns

### Resolve once the backend accepted the event, with its id

Use this when the endpoint answers with its own reference for the event.

```ts
import { http } from "@priemskiyyy/trace-http";
import { z } from "zod";

const acknowledgement = z.object({ id: z.string() });

export const backend = http({
  request: async ({ event, signal }) => {
    const response = await fetch("/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": event.id,
      },
      body: JSON.stringify(event),
      signal,
    });

    if (!response.ok) {
      throw new Error(`The events endpoint answered ${response.status}.`);
    }

    const answer = acknowledgement.safeParse(await response.json());

    if (!answer.success) {
      return;
    }

    return { id: answer.data.id };
  },
});
```

| What `request` does                                        | The outcome                                                      |
| ---------------------------------------------------------- | ---------------------------------------------------------------- |
| resolves with nothing, once the backend accepted the event | `submitted`, `backend-acknowledged`, `event: null`               |
| resolves with `{ id }`, the backend's reference            | `submitted`, `backend-acknowledged`, `event: { id }`             |
| throws or rejects                                          | `failed`, with your error                                        |
| outlives the Trace's `timeout` (5000 ms by default)        | `indeterminate`: `signal` aborts, and the event may have arrived |

- The answer comes from outside, so parse it with a schema. Resolve with `{ id }` only when the backend answered with a string id, and with nothing otherwise.
- The endpoint answers `2xx` only once the event is safe.
- The endpoint treats the idempotency key as the event's identity: it stores the key, and answers a repeat with its first result without recording the event twice.
- The endpoint validates the body, because it comes from a client. A TypeScript backend can share the `TrackedEvent` type from `@priemskiyyy/trace`.

### Keep events with their account

Use this when `request` awaits something account-dependent, such as a fresh token.

```ts
import { http } from "@priemskiyyy/trace-http";
import { getSession } from "src/session";

export const backend = http({
  request: async ({ event, signal }) => {
    const session = await getSession();
    const { user } = event.identity;

    if (user !== null && user.id !== session.userId) {
      throw new Error("The event belongs to another account.");
    }

    const response = await fetch("/api/events", {
      method: "POST",
      headers: {
        authorization: `Bearer ${session.token}`,
        "content-type": "application/json",
        "idempotency-key": event.id,
      },
      body: JSON.stringify(event),
      signal,
    });

    if (!response.ok) {
      throw new Error(`The events endpoint answered ${response.status}.`);
    }
  },
});
```

- HTTP has no identity methods: identity travels on each event as `event.identity`.
- Trace never hands `request` an identified event whose identity generation has passed: a switch or sign-out drops it as `identity-changed` first. So a client that authenticates as whoever is signed in now never sends another account's event.
- An anonymous event waiting at a sign-in is still sent, with `identity.user: null`.
- When `request` awaits something account-dependent, compare `event.identity.user` with your own session before sending, as here.

## Common Mistakes

### CRITICAL: Resolving when the backend refused the event

Wrong:

```ts
import { http } from "@priemskiyyy/trace-http";

export const backend = http({
  request: async ({ event, signal }) => {
    await fetch("/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": event.id,
      },
      body: JSON.stringify(event),
      signal,
    });
  },
});
```

Correct:

```ts
import { http } from "@priemskiyyy/trace-http";

export const backend = http({
  request: async ({ event, signal }) => {
    const response = await fetch("/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": event.id,
      },
      body: JSON.stringify(event),
      signal,
    });

    if (!response.ok) {
      throw new Error(`The events endpoint answered ${response.status}.`);
    }
  },
});
```

`fetch` resolves for a 4xx or 5xx answer. So every refused event settles `submitted` with `backend-acknowledged`, the strongest evidence Trace reports. Check `response.ok` and throw. Source: docs/http-backend.md#what-request-must-do.

### HIGH: Not awaiting the request

Wrong:

```ts
import { http } from "@priemskiyyy/trace-http";

export const backend = http({
  request: ({ event, signal }) => {
    fetch("/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": event.id,
      },
      body: JSON.stringify(event),
      signal,
    });
  },
});
```

Correct:

```ts
import { http } from "@priemskiyyy/trace-http";

export const backend = http({
  request: async ({ event, signal }) => {
    const response = await fetch("/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": event.id,
      },
      body: JSON.stringify(event),
      signal,
    });

    if (!response.ok) {
      throw new Error(`The events endpoint answered ${response.status}.`);
    }
  },
});
```

The function returns before the backend answers, so `backend-acknowledged` proves nothing and a failure is never reported. Return or await the request. Source: src/http.ts.

### HIGH: Dropping `signal`

Wrong:

```ts
import { http } from "@priemskiyyy/trace-http";

export const backend = http({
  request: async ({ event }) => {
    const response = await fetch("/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": event.id,
      },
      body: JSON.stringify(event),
    });

    if (!response.ok) {
      throw new Error(`The events endpoint answered ${response.status}.`);
    }
  },
});
```

Correct:

```ts
import { http } from "@priemskiyyy/trace-http";

export const backend = http({
  request: async ({ event, signal }) => {
    const response = await fetch("/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": event.id,
      },
      body: JSON.stringify(event),
      signal,
    });

    if (!response.ok) {
      throw new Error(`The events endpoint answered ${response.status}.`);
    }
  },
});
```

Without `signal`, a request past the timeout or the Trace's disposal keeps running after its outcome settled `indeterminate`. Pass it to `fetch` or your client. Source: docs/http-backend.md#what-request-must-do.

### HIGH: No idempotency key

Wrong:

```ts
import { http } from "@priemskiyyy/trace-http";

export const backend = http({
  request: async ({ event, signal }) => {
    const response = await fetch("/api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(event),
      signal,
    });

    if (!response.ok) {
      throw new Error(`The events endpoint answered ${response.status}.`);
    }
  },
});
```

Correct:

```ts
import { http } from "@priemskiyyy/trace-http";

export const backend = http({
  request: async ({ event, signal }) => {
    const response = await fetch("/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": event.id,
      },
      body: JSON.stringify(event),
      signal,
    });

    if (!response.ok) {
      throw new Error(`The events endpoint answered ${response.status}.`);
    }
  },
});
```

Without `event.id` as the key, a retry by your client or a repeated delivery is recorded twice. Send it, and make the endpoint answer a repeat with its first result. Source: docs/http-backend.md#what-request-must-do.

### MEDIUM: Retrying until past the timeout

A retry loop inside `request` that outlives `timeout` settles the event `indeterminate`, even if a later attempt succeeds. Bound retries well inside `timeout`, or retry outside Trace. Source: docs/http-backend.md#what-it-does-not-do.

## Completion

- Track an event while the endpoint answers `500`, or while the network is off: its outcome for this destination is `failed`. If it is `submitted`, `request` resolves without checking `response.ok`; throw when the check fails.
- Track an event against a working endpoint: its outcome is `submitted` with `backend-acknowledged`. If it is `indeterminate`, the request outlived `timeout`; bound retries and batching well inside it.
- Open a request in the browser's network panel: it carries the event id in the `idempotency-key` header, and `request` passes `signal` to the client. If either is missing, add it as in Setup.
- Send one event twice with the same idempotency key: the endpoint records it once and answers the repeat with its first result. If it records two, store the key on the endpoint.
