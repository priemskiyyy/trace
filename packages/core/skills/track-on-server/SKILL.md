---
name: track-on-server
description: "Use when tracking analytics events from a Node server, an API route, a serverless or edge function, or a background job with Trace (@priemskiyyy/trace): one Trace per request or job over a shared SDK client, the server adapters trace-posthog-node, trace-amplitude-node, trace-segment-node and trace-mixpanel-node with anonymousId, the HTTP adapter on a server, flush and dispose before a handler returns, waitUntil, concurrent servers, consent per request, and what a Trace does during server rendering."
metadata:
  purpose: "Teach the server lifecycle: the application owns one SDK client per process, every request or job builds, starts, flushes and disposes its own Trace so two users never share one, and signed-out traffic carries the visitor id the application already keeps."
  type: core
  library: "@priemskiyyy/trace"
  library_version: "0.1.0"
sources:
  - src/utils/Trace.ts
  - priemskiyyy/trace:docs/servers.md
  - priemskiyyy/trace:docs/server-rendering.md
  - priemskiyyy/trace:docs/flush.md
  - priemskiyyy/trace:packages/adapters/posthog-node/src/types/PostHogAdapterOptions.ts
  - priemskiyyy/trace:packages/adapters/amplitude-node/README.md
  - priemskiyyy/trace:packages/adapters/mixpanel-node/README.md
requires:
  - trace-runtime
  - identify-users
---

# Tracking on a server

Read trace-runtime and identify-users first. A server handles many users at once, so it never shares one Trace between requests: it constructs one SDK client for the process, and every request or job builds its own Trace over that client, which never holds more than that request's user. Constructing a Trace is cheap and opens nothing.

## Setup

```ts
// src/analytics.ts
import { Trace } from "@priemskiyyy/trace";
import { posthog } from "@priemskiyyy/trace-posthog-node";
import { PostHog } from "posthog-node";
import { events } from "src/events";

export const client = new PostHog("phc_project_api_key");

export const createRequestTrace = (visitorId: string) => {
  const trace = new Trace({
    events,
    destinations: {
      research: posthog({ sdk: client, anonymousId: visitorId }),
    },
  });

  trace.start();

  return trace;
};
```

```ts
// src/checkout.ts
import { createRequestTrace } from "src/analytics";

type CheckoutRequest = {
  visitorId: string;
  user: { id: string; plan: string } | null;
  cart: { id: string; total: number };
};

export const handleCheckout = async (request: CheckoutRequest) => {
  const trace = createRequestTrace(request.visitorId);

  if (request.user !== null) {
    trace.user({ id: request.user.id, traits: { plan: request.user.plan } });
  }

  try {
    trace.track("Checkout Started", {
      cart: { id: request.cart.id },
      value: request.cart.total,
      currency: "EUR",
    });
  } finally {
    await trace.flush();
    trace.dispose();
  }
};
```

`flush` never rejects and `dispose` never throws, so the `finally` only guarantees they run when your own code throws. `visitorId` is the visitor id your application already keeps for signed-out traffic, such as a cookie.

## Core Patterns

### Pick the server adapter and pass `anonymousId`

| Provider  | Package                | `anonymousId`                                                      |
| --------- | ---------------------- | ------------------------------------------------------------------ |
| PostHog   | `trace-posthog-node`   | a signed-out call goes under it; a sign-in merges it into the user |
| Amplitude | `trace-amplitude-node` | sent as `device_id`, beside `user_id` once there is one            |
| Segment   | `trace-segment-node`   | carried by every call, beside the user id once there is one        |
| Mixpanel  | `trace-mixpanel-node`  | sent as `$device_id`, beside `$user_id` once there is one          |
| HTTP      | `trace-http`           | none: add your own visitor id in your `request`                    |

The server SDKs hold no user between calls: every call names its own user, so none of these sessions has `reset`, and Trace plans no identity switch between requests. PostHog Node alone keeps `identify`, to send the `$identify` that merges a visitor's history into the user at sign-in; the others have neither `identify` nor `reset` and use their identity methods only to update the profile of the user an update names. Without `anonymousId`, an event with no signed-in user is `skipped: unidentified`. The server adapters have no `collection`: gate a request with `trace.consent.set(...)` before `trace.start()` (gate-consent).

### Flush before the response, or hand it to `waitUntil`

```ts
import { createRequestTrace } from "src/analytics";

export const handleFetch = async (
  request: Request,
  context: { waitUntil: (work: Promise<unknown>) => void },
) => {
  const trace = createRequestTrace(
    request.headers.get("x-visitor-id") ?? crypto.randomUUID(),
  );

  trace.track("App Opened");

  context.waitUntil(
    trace.flush({ timeout: 2_000 }).then(() => {
      trace.dispose();
    }),
  );

  return new Response("ok");
};
```

A serverless or edge function may be frozen once the response is sent. `flush` waits for the hand-offs accepted before the call, finishes an identity update pending at the call, then asks the SDK to flush, within the timeout (2000 ms by default). Unlike Trace's other timers, a pending flush keeps a Node process alive, because its caller waits for it. A request without a visitor id gets a fresh one, never a shared placeholder that would merge every such visitor into one.

### Flush once at shutdown on a concurrent server

One request at a time, such as a serverless function, flushes every request. A long-running server that handles requests concurrently shares one client, so one Trace's `flush()` can wait for or report another request's events too (PostHog, Segment), and Amplitude's Node SDK skips a flush that overlaps another and leaves its events to its own 10-second timer, so that `trace.flush()` answers `timeout` unless its time outlasts that timer. There, let the client send on its own schedule, dispose each request's Trace when the request ends, and flush the client once at shutdown. The HTTP adapter has no queue: its `flush()` only waits for requests in flight and reports `unsupported`.

### Shut the client down once, with the process

```ts
import { client } from "src/analytics";

export const handleShutdown = async () => {
  await client.shutdown();
};
```

Trace never constructs, configures or closes a provider SDK: your application owns `client.shutdown()`, `closeAndFlush()` or the equivalent, called once when the process ends, never by a request.

### Server rendering

Importing a module that creates a Trace does nothing during a server render. If the browser Trace is only started in client code, `track` calls made on the server wait in each destination's buffer for `buffer.maxAge` (30 seconds by default) and are then `dropped: buffer-expired`. To track during a render, use a per-request Trace over a server adapter as above. The framework bindings render on the server without effect, with statuses `idle` and every purpose `unknown`.

## Common Mistakes

### CRITICAL: One Trace shared by every request

Wrong:

```ts
import { Trace } from "@priemskiyyy/trace";
import { posthog } from "@priemskiyyy/trace-posthog-node";
import { PostHog } from "posthog-node";
import { events } from "src/events";

const trace = new Trace({
  events,
  destinations: {
    research: posthog({ sdk: new PostHog("phc_project_api_key") }),
  },
});

trace.start();

export const handleCheckout = (user: { id: string }, cartId: string) => {
  trace.user(user);
  trace.track("Checkout Started", {
    cart: { id: cartId },
    value: 49.5,
    currency: "EUR",
  });
};
```

Correct: build the Trace inside the handler, as in Setup. A module-level Trace holds one current user: concurrent requests switch it under each other, a switch drops the events another request left waiting as `identity-changed`, and an event can carry the traits and groups of whoever was set last. A `trace.scope()` per request does not help either, because a scope holds no identity. Source: docs/servers.md, docs/context-and-scopes.md#scopes.

### HIGH: Returning before `flush`

A handler that tracks and returns lets the runtime freeze or exit with events still in the SDK's queue or in flight. Await `trace.flush()`, or pass it to `waitUntil`, before the response, then `dispose()`. Source: docs/server-rendering.md#flush-before-the-runtime-freezes.

### HIGH: No `anonymousId` for signed-out traffic

Without it, every event of a signed-out visitor is `skipped: unidentified` for PostHog, Amplitude, Segment and Mixpanel. Pass the visitor id your application keeps, such as the cookie the browser SDK already set. Source: docs/servers.md#the-four-server-adapters.

### HIGH: Closing the shared client per request

`await client.shutdown()` inside a handler stops the client every later request shares. Dispose the request's Trace; close the client once at process exit. Source: docs/servers.md#shutting-the-client-down.

### MEDIUM: Flushing every request on a concurrent server

Overlapping flushes on one shared client wait for and report each other's events, and Amplitude answers `timeout` for a skipped flush. Flush per request only where one request runs at a time. Source: docs/servers.md#flushing-and-concurrency.

### MEDIUM: Tracking during a render with the browser Trace

Those events wait in a buffer that is never opened on the server and expire after 30 seconds. Track browser interactions on the client, and server-side facts with a per-request server Trace. Source: docs/server-rendering.md#whether-to-start-on-the-server.

## Completion

- Every request or job that tracks builds its own Trace and ends with `await trace.flush()` (or `waitUntil`) and `trace.dispose()`.
- No `trace.user(...)` call is made on a Trace created at module scope in server code.
- Signed-out events settle `submitted`, not `skipped: unidentified`.
- The SDK client is constructed once per process and shut down once.
