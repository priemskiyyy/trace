---
name: http-adapter
description: "Use when sending Trace (@priemskiyyy/trace) events to your own backend or collector with @priemskiyyy/trace-http: http({ request }) over fetch or your API client, awaiting the response and throwing on a non-2xx status, passing signal, event.id as the idempotency key, resolving with { id }, keepalive, batching inside request, what the endpoint must answer, events and accounts, and why the adapter has no retry, queue or flush. Not for writing an adapter for a third-party provider (write-adapter)."
metadata:
  purpose: "Teach the HTTP adapter's contract: request resolves only once the backend accepted the event and throws otherwise, because its answer is the backend-acknowledged evidence on every receipt; it passes signal and the event id, and leaves retries and batching to the application's client."
  type: core
  library: "@priemskiyyy/trace-http"
  library_version: "0.1.0"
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

This skill builds on `@priemskiyyy/trace#trace-runtime`; read it first. `@priemskiyyy/trace-http` sends each event through a `request` function you write over your own client. It is the only built-in adapter whose evidence rests on your server's answer: when `request` resolves, the outcome is `submitted` with `backend-acknowledged`.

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

`request` receives `{ event, signal }`: the frozen, sanitized event every destination receives (`id`, `name`, `properties`, `context`, `identity`, `timestamp`) and an `AbortSignal`. The adapter is cold and `open` never fails, so the destination is `ready` as soon as the Trace starts. `trace.destination("backend").native` is your `request` function.

## Core Patterns

### Know what each answer of `request` means

| `request`                                                  | The outcome                                                      |
| ---------------------------------------------------------- | ---------------------------------------------------------------- |
| resolves with nothing, once the backend accepted the event | `submitted`, `backend-acknowledged`, `event: null`               |
| resolves with `{ id }`, the backend's reference            | `submitted`, `backend-acknowledged`, `event: { id }`             |
| throws or rejects                                          | `failed`, with your error                                        |
| outlives the Trace's `timeout` (5000 ms by default)        | `indeterminate`: `signal` aborts, and the event may have arrived |

The event travels whole, so the only `losses` on the receipt are what Trace's own sanitizer removed.

### Return the backend's id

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

The answer comes from outside, so parse it with a schema: resolve with `{ id }` only when the backend answered with a string id, and with nothing otherwise.

### Build the endpoint to match

- Answer `2xx` only once the event is safe.
- Treat the idempotency key as the event's identity: store it, and answer a repeat with its first result without recording the event twice.
- Validate the body: it comes from a client. A TypeScript backend can share the `TrackedEvent` type from `@priemskiyyy/trace`.

### Keep events with their account

HTTP has no identity methods: identity travels on each event as `event.identity`. Trace never hands `request` an identified event whose generation has passed: a switch or sign-out drops it as `identity-changed` first, so a client that authenticates as whoever is signed in now never sends another account's event. An anonymous event waiting at a sign-in is still sent, with `identity.user: null`. If `request` awaits something account-dependent, such as a fresh token, compare `event.identity.user` with your own session before sending.

### Batch, retry and flush in your own client

The adapter has no retry, no queue, no batching and no offline storage, and no `flush`: `trace.flush()` waits for requests in flight and answers `unsupported` for this destination. To batch, collect events inside `request` and resolve each once its batch is accepted, keeping the window well under `timeout`. To retry, retry inside your client, where the idempotency key makes it safe. On a server, the HTTP adapter has no notion of an anonymous visitor: add your own visitor id inside `request`.

## Common Mistakes

### CRITICAL: Resolving when the backend refused the event

Wrong:

```ts
import { http } from "@priemskiyyy/trace-http";

export const backend = http({
  request: async ({ event }) => {
    await fetch("/api/events", {
      method: "POST",
      body: JSON.stringify(event),
    });
  },
});
```

Correct: check `response.ok` and throw, as in Setup. `fetch` resolves for a `4xx` or `5xx`, so every refused event settles `submitted` with `backend-acknowledged`, the strongest evidence Trace reports. Source: docs/http-backend.md#what-request-must-do.

### HIGH: Not awaiting the request

`request: ({ event }) => { fetch(...) }` resolves before the backend answers, so `backend-acknowledged` proves nothing and a failure is never reported. Return or await the request. Source: src/http.ts.

### HIGH: Dropping `signal`

Without `signal`, a request past the timeout or the Trace's disposal keeps running after its outcome settled `indeterminate`. Pass it to `fetch` or your client. Source: docs/http-backend.md#what-request-must-do.

### HIGH: No idempotency key

Without `event.id` as the key, a retry by your client or a repeated delivery is recorded twice. Send it, and make the endpoint answer a repeat with its first result. Source: docs/http-backend.md#what-request-must-do.

### MEDIUM: Retrying until past the timeout

A retry loop inside `request` that outlives `timeout` settles the event `indeterminate`, even if a later attempt succeeds. Bound retries well inside `timeout`, or retry outside Trace. Source: docs/http-backend.md#what-it-does-not-do.

## Completion

- A refused request (`4xx`, `5xx`, network error) settles the receipt `failed`; an accepted one settles `submitted` with `backend-acknowledged`.
- Every request carries `event.id` as its idempotency key and passes `signal`.
- The endpoint stores the key and answers a repeat without recording it again.
