---
name: track-on-server
description: "Use when tracking analytics from a Node server, an API route, a serverless or edge function, or a background job with `@priemskiyyy/trace`: building one Trace per request over a shared SDK client, choosing the PostHog, Amplitude, Segment or Mixpanel server adapter, tracking signed-out visitors, flushing before a handler returns or through waitUntil, running a concurrent server, gating consent per request, and tracking during server rendering. Not for the browser or app Trace, or flushing when a page hides (trace-runtime)."
metadata:
  purpose: "Teach the server lifecycle: the application owns one SDK client per process, every request or job builds, starts, flushes and disposes its own Trace so two users never share one, and signed-out traffic carries the visitor id the application already keeps."
  type: core
  library: "@priemskiyyy/trace"
  library_version: "0.1.1"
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

Read trace-runtime and identify-users first. A server handles many users at once, so it never shares one Trace between requests. Constructing a Trace is cheap and opens nothing.

## Rules

- Construct one SDK client for the process, and build a new Trace over it for every request or job (Setup, mistake "One Trace shared by every request").
- Pass the visitor id your application already keeps as `anonymousId` (pattern "Pick the server adapter and pass `anonymousId`").
- Flush before the response, or hand the flush to `waitUntil`, then dispose the request's Trace (pattern "Flush before the response, or hand it to `waitUntil`").
- On a long-running server that handles requests concurrently, dispose each request's Trace and flush the client once at shutdown (pattern "Flush once at shutdown on a concurrent server").
- Shut the SDK client down once, when the process ends, never in a request (pattern "Shut the client down once, with the process").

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

- The client is created once for the process. Each request or job builds its own Trace over it, and that Trace never holds more than that request's user.
- `flush` never rejects and `dispose` never throws, so the `finally` only guarantees they run when your own code throws.
- `visitorId` is the visitor id your application already keeps for signed-out traffic, such as a cookie.

## Core Patterns

### Pick the server adapter and pass `anonymousId`

Use the server package for your provider, and pass the visitor id your application keeps as `anonymousId`. This example swaps Amplitude into the Setup's `createRequestTrace`.

```ts
import * as Amplitude from "@amplitude/analytics-node";
import { Trace } from "@priemskiyyy/trace";
import { amplitude } from "@priemskiyyy/trace-amplitude-node";
import { events } from "src/events";

Amplitude.init("amplitude_api_key");

export const createRequestTrace = (visitorId: string) => {
  const trace = new Trace({
    events,
    destinations: {
      product: amplitude({
        sdk: Amplitude,
        Identify: Amplitude.Identify,
        anonymousId: visitorId,
      }),
    },
  });

  trace.start();

  return trace;
};
```

| Provider  | Package                | What `anonymousId` does                                            |
| --------- | ---------------------- | ------------------------------------------------------------------ |
| PostHog   | `trace-posthog-node`   | A signed-out call goes under it. A sign-in merges it into the user |
| Amplitude | `trace-amplitude-node` | Sent as `device_id`, beside `user_id` once there is one            |
| Segment   | `trace-segment-node`   | Carried by every call, beside the user id once there is one        |
| Mixpanel  | `trace-mixpanel-node`  | Sent as `$device_id`, beside `$user_id` once there is one          |
| HTTP      | `trace-http`           | No such option. Add your own visitor id in your `request`          |

- The server SDKs hold no user between calls, because every call names its own user. So none of these adapters has `reset`, and Trace plans no identity switch between requests.
- PostHog Node alone keeps `identify`, to send the `$identify` that merges a visitor's history into the user at sign-in. The others have neither `identify` nor `reset`, and use their identity methods only to update the profile of the user an update names.
- Without `anonymousId`, an event with no signed-in user is `skipped: unidentified`.
- The server adapters have no `collection`. Gate a request with `trace.consent.set` before `trace.start()` (gate-consent).

### Flush before the response, or hand it to `waitUntil`

Use `waitUntil` in a serverless or edge function, which may be frozen once the response is sent.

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

- `flush` waits for the hand-offs accepted before the call, and finishes an identity update pending at the call. Then it asks the SDK to flush, all within the timeout (2000 ms by default).
- Unlike Trace's other timers, a pending flush keeps a Node process alive, because its caller waits for it.
- A request without a visitor id gets a fresh one. Never use one shared stand-in id, which would merge every such visitor into one.

### Flush once at shutdown on a concurrent server

Use this on a long-running server that handles requests concurrently: let the client send on its own schedule, dispose each request's Trace when the request ends, and flush the client once at shutdown.

```ts
import { createRequestTrace } from "src/analytics";

export const handleSearch = (visitorId: string, query: string) => {
  const trace = createRequestTrace(visitorId);

  trace.track("Search Performed", { query });
  trace.dispose();
};
```

- A server that runs one request at a time, such as a serverless function, flushes every request instead.
- Concurrent requests share one client. With PostHog and Segment, one Trace's `flush()` can wait for or report another request's events too.
- Amplitude's Node SDK skips a flush that overlaps another, and leaves its events to its own 10-second timer. That `trace.flush()` answers `timeout` unless its time outlasts that timer.
- The HTTP adapter has no queue. Its `flush()` only waits for requests in flight and reports `unsupported`.

### Shut the client down once, with the process

Call this from the process's shutdown hook.

```ts
import { client } from "src/analytics";

export const handleShutdown = async () => {
  await client.shutdown();
};
```

- Trace never constructs, configures or closes a provider SDK.
- Your application owns `client.shutdown()`, `closeAndFlush()` or the equivalent, called once when the process ends, never by a request.

### Track during a server render with a per-request Trace

Use a per-request Trace over a server adapter to track during a server render, such as in a page's data loader.

```ts
import { createRequestTrace } from "src/analytics";

export const loadSearchPage = async (visitorId: string, query: string) => {
  const trace = createRequestTrace(visitorId);

  trace.track("Search Performed", { query });
  await trace.flush();
  trace.dispose();

  return { query };
};
```

- Importing a module that creates a Trace does nothing during a server render.
- If the browser Trace is only started in client code, `track` calls made on the server wait in each destination's buffer for `buffer.maxAge` (30 seconds by default). They are then `dropped: buffer-expired`.
- The framework bindings render on the server without effect. They read the placeholders: statuses `idle` and every purpose `unknown`.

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

Correct:

```ts
import { createRequestTrace } from "src/analytics";

export const handleCheckout = async (
  visitorId: string,
  user: { id: string },
  cartId: string,
) => {
  const trace = createRequestTrace(visitorId);

  trace.user(user);
  trace.track("Checkout Started", {
    cart: { id: cartId },
    value: 49.5,
    currency: "EUR",
  });
  await trace.flush();
  trace.dispose();
};
```

A module-level Trace holds one current user. Concurrent requests switch it under each other, a switch drops the events another request left waiting as `identity-changed`, and an event can carry the traits and groups of whoever was set last. A `trace.scope()` per request does not help either, because a scope holds no identity. Source: docs/servers.md, docs/context-and-scopes.md#scopes.

### HIGH: Returning before `flush`

Wrong:

```ts
import { createRequestTrace } from "src/analytics";

export const handleFetch = (request: Request) => {
  const trace = createRequestTrace(
    request.headers.get("x-visitor-id") ?? crypto.randomUUID(),
  );

  trace.track("App Opened");

  return new Response("ok");
};
```

Correct:

```ts
import { createRequestTrace } from "src/analytics";

export const handleFetch = async (request: Request) => {
  const trace = createRequestTrace(
    request.headers.get("x-visitor-id") ?? crypto.randomUUID(),
  );

  trace.track("App Opened");
  await trace.flush();
  trace.dispose();

  return new Response("ok");
};
```

A handler that tracks and returns lets the runtime freeze or exit with events still in the SDK's queue or in flight. Await `trace.flush()`, or pass it to `waitUntil`, before the response, then call `dispose()`. Source: docs/server-rendering.md#flush-before-the-runtime-freezes.

### HIGH: No `anonymousId` for signed-out traffic

Wrong:

```ts
import { Trace } from "@priemskiyyy/trace";
import { posthog } from "@priemskiyyy/trace-posthog-node";
import { client } from "src/analytics";
import { events } from "src/events";

export const createRequestTrace = () => {
  const trace = new Trace({
    events,
    destinations: { research: posthog({ sdk: client }) },
  });

  trace.start();

  return trace;
};
```

Correct:

```ts
import { Trace } from "@priemskiyyy/trace";
import { posthog } from "@priemskiyyy/trace-posthog-node";
import { client } from "src/analytics";
import { events } from "src/events";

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

Without it, every event of a signed-out visitor is `skipped: unidentified` for PostHog, Amplitude, Segment and Mixpanel. Pass the visitor id your application keeps, such as the cookie the browser SDK already set. Source: docs/servers.md#the-four-server-adapters.

### HIGH: Closing the shared client per request

Wrong:

```ts
import { client, createRequestTrace } from "src/analytics";

export const handleSearch = async (visitorId: string, query: string) => {
  const trace = createRequestTrace(visitorId);

  trace.track("Search Performed", { query });
  await trace.flush();
  trace.dispose();
  await client.shutdown();
};
```

Correct:

```ts
import { client, createRequestTrace } from "src/analytics";

export const handleSearch = async (visitorId: string, query: string) => {
  const trace = createRequestTrace(visitorId);

  trace.track("Search Performed", { query });
  await trace.flush();
  trace.dispose();
};

export const handleShutdown = async () => {
  await client.shutdown();
};
```

`client.shutdown()` inside a handler stops the client that every later request shares. Dispose the request's Trace, and close the client once at process exit. Source: docs/servers.md#shutting-the-client-down.

### MEDIUM: Flushing every request on a concurrent server

Overlapping flushes on one shared client wait for and report each other's events, and Amplitude answers `timeout` for a skipped flush. Flush per request only where one request runs at a time. Source: docs/servers.md#flushing-and-concurrency.

### MEDIUM: Tracking during a render with the browser Trace

Those events wait in a buffer that is never opened on the server, and expire after 30 seconds. Track browser interactions on the client, and server-side facts with a per-request server Trace. Source: docs/server-rendering.md#whether-to-start-on-the-server.

## Completion

- In server code, `grep -rn "new Trace(" src` finds every Trace built inside a function that a request or job calls, never at module scope, so no `trace.user(...)` call reaches a module-scope Trace. Move a module-scope Trace into a per-request function as in Setup.
- Every request or job that tracks ends with `await trace.flush()`, or hands the flush to `waitUntil`, and then `trace.dispose()`. On a concurrent server it ends with `trace.dispose()` alone. Add whichever call is missing.
- Signed-out events settle `submitted`, not `skipped: unidentified`. If they are skipped, pass `anonymousId` to the server adapter.
- The SDK client is constructed once per process and shut down once. `grep -rnE "shutdown\(\)|closeAndFlush\(\)" src` finds only the process shutdown hook; move any call in a handler there.
