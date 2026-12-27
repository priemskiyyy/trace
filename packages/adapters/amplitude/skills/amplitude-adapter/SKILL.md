---
name: amplitude-adapter
description: "Use when sending Trace (@priemskiyyy/trace) events to Amplitude in the browser or React Native with `@priemskiyyy/trace-amplitude`: initializing the SDK opted out, adding the identity plugin, a destination failing with NOT_INITIALIZED, identifying users and groups, turning Amplitude's collection on with consent, flushing to learn whether uploads succeeded, how events map to Amplitude fields and losses, and reaching the SDK for features Trace does not wrap. Not for the Ampli wrapper (trace-ampli) or the Node SDK (track-on-server)."
metadata:
  purpose: "Teach the Amplitude destination: the app initializes Amplitude opted out, adds one identity plugin after init so each call is filed under the user and device it was tracked with, passes the SDK, its Identify class and the plugin, and never re-inits or removes the plugin while Trace is running."
  type: core
  library: "@priemskiyyy/trace-amplitude"
  library_version: "0.1.1"
sources:
  - src/amplitude.ts
  - src/identityPlugin.ts
  - README.md
  - priemskiyyy/trace:docs/adapters/amplitude.md
requires:
  - "@priemskiyyy/trace#trace-runtime"
  - "@priemskiyyy/trace#gate-consent"
  - "@priemskiyyy/trace#identify-users"
---

# Amplitude

Read `@priemskiyyy/trace#trace-runtime`, `@priemskiyyy/trace#gate-consent` and `@priemskiyyy/trace#identify-users` first: this skill builds on them.

## Rules

- Await the promise of `init` once, with `optOut: true` when consent gates the destination (Setup).
- Add one `identityPlugin()` to the SDK you pass as `sdk`, after `init` finished and before the Trace starts (Add one identity plugin to the SDK you pass).
- Never call `init` again or remove the plugin while the Trace runs (Common Mistakes).
- Identify users and groups through the Trace, never through the SDK (Identify users and groups through the Trace).
- Flush when the page hides to learn whether Amplitude accepted the uploads (Flush to learn whether uploads succeeded).

## Setup

```ts
// src/trace.ts
import * as Amplitude from "@amplitude/analytics-browser";
import { Trace } from "@priemskiyyy/trace";
import { amplitude, identityPlugin } from "@priemskiyyy/trace-amplitude";
import { events } from "src/events";

await Amplitude.init("amplitude_api_key", { autocapture: false, optOut: true })
  .promise;

const plugin = identityPlugin();

Amplitude.add(plugin);

export const trace = new Trace({
  events,
  destinations: {
    product: amplitude({
      sdk: Amplitude,
      Identify: Amplitude.Identify,
      plugin,
    }),
  },
  consent: { product: ["analytics"] },
});
```

| Option     | Meaning                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------- |
| `sdk`      | The SDK your application initialized: the module namespace or a `createInstance()` instance |
| `Identify` | Amplitude's `Identify` class from the same SDK; traits and group traits travel through it   |
| `plugin`   | The plugin from `identityPlugin()`, added to that same SDK with `add(plugin)`               |

`@priemskiyyy/trace-amplitude` sends each event as one Amplitude `track` call. The event's id becomes `insert_id`, and its time becomes `time`. It supports `@amplitude/analytics-browser` 2.45 or newer and `@amplitude/analytics-react-native` 1.10 or newer, and imports no SDK. Amplitude fills in a call's user and device only when its timeline processes the call, so the plugin you add files each call under the user and device it was tracked with.

| Trace        | Amplitude                                                                          |
| ------------ | ---------------------------------------------------------------------------------- |
| `name`       | the event type, unchanged                                                          |
| `properties` | `event_properties`                                                                 |
| `context`    | `event_properties` too, under the event's own; a shadowed key is an `omitted` loss |
| `id`         | `insert_id`: Amplitude ignores a repeat from the same device for 7 days            |
| `timestamp`  | `time`                                                                             |

A property value over 1,024 characters is sent for Amplitude to cut, and reported `truncated`. An object past the 40th layer is left out as `unsupported`.

- Until Amplitude has set up the plugin and knows its device, `trace.start()` fails the destination with `TraceError` `NOT_INITIALIZED`. Await the promise of `init`, add the plugin, then call `trace.start()`, again if it already failed.
- On React Native, import the SDK from `@amplitude/analytics-react-native`. Its `init` takes the user id second: `Amplitude.init("amplitude_api_key", undefined, { optOut: true })`.
- `trace.destination("product").native` is the SDK you passed in, for features Trace does not wrap. Calls on it bypass Trace's validation, consent, privacy and receipts.

## Core Patterns

### Add one identity plugin to the SDK you pass

Use this for every Amplitude destination, including one over an SDK from `createInstance()`.

```ts
import { createInstance, Identify } from "@amplitude/analytics-browser";
import { amplitude, identityPlugin } from "@priemskiyyy/trace-amplitude";

const sdk = createInstance();

await sdk.init("amplitude_api_key", { autocapture: false, optOut: true })
  .promise;

const plugin = identityPlugin();

sdk.add(plugin);

export const product = amplitude({ sdk, Identify, plugin });
```

- Create one plugin per SDK, and add it after `init` finished. Amplitude keeps one plugin per name, so a second `identityPlugin()` on the same SDK is never set up, and a destination given it fails with `NOT_INITIALIZED`.
- The module namespace and each `createInstance()` are different SDKs: add the plugin to the one you pass as `sdk`.
- Destinations over the same SDK would share one plugin, but one SDK belongs under one destination anyway.
- Amplitude takes the plugin out on `remove()` and on every later `init()`. From then until it is added again, each event and each trait or group change fails with `NOT_INITIALIZED` rather than going out under whichever user Amplitude holds.

### Identify users and groups through the Trace

Use this at sign-in, on a trait or group change, and at sign-out.

```ts
import { trace } from "src/trace";

type SignedInUser = { id: string; plan: string; workspaceId: string };

export const handleSignIn = (user: SignedInUser) => {
  trace.user({ id: user.id, traits: { plan: user.plan } });
  trace.group("workspace", { id: user.workspaceId, traits: { seats: 12 } });
};

export const handleSignOut = () => {
  trace.user(null);
};
```

| Identity step      | Amplitude call                                                                 |
| ------------------ | ------------------------------------------------------------------------------ |
| a user             | `setUserId(id)`                                                                |
| traits             | one `Identify` per change: an `unset` per removed trait, a `set` per value     |
| a group            | `setGroup(type, id)`, and for its traits a `groupIdentify(type, id, identify)` |
| leaving a group    | `setGroup(type, [])`, best effort: Amplitude documents no way to leave         |
| sign-out or switch | `reset()`, which clears the user id and starts a new device id                 |

- A trait `Identify` would refuse, or one holding a string over 1,024 characters, is left out whole and reported as `identity step unsupported`.

### Flush to learn whether uploads succeeded

Use this when the page hides or the app goes to the background.

```ts
import { trace } from "src/trace";

document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "hidden") {
    return;
  }

  const { destinations } = await trace.flush({ timeout: 1_000 });

  if (destinations.product?.status === "failed") {
    console.warn("Amplitude refused an upload", destinations.product.error);
  }
});
```

- `track` answers `submitted` with `sdk-call-returned` once Amplitude took the call. The upload happens later.
- `trace.flush()` calls Amplitude's `flush()` and waits for the upload of every event, trait and group this destination handed over.
- It answers `flushed` when Amplitude accepted all of them. It answers `failed` with `TraceError` `DELIVERY_FAILED` when any upload since the last answered flush got a non-2xx status or rejected.

### Turn Amplitude's own collection on with consent

Use this when consent gates the destination, as in Setup.

```ts
import { trace } from "src/trace";

export const handleAcceptClick = () => {
  trace.consent.set({ analytics: "granted" });
};

export const handleWithdrawClick = () => {
  trace.consent.set({ analytics: "denied" });
};
```

- Initialize Amplitude with `optOut: true` when the destination is gated.
- Trace calls `setOptOut(false)` once every purpose is granted, and `setOptOut(true)` when one is withdrawn. Amplitude keeps the setting across page loads.
- Autocapture, sessions and attribution are Amplitude's own and run outside Trace's gate, so configure them in `init`.

## Common Mistakes

### CRITICAL: A plugin that was never added to the SDK

Wrong:

```ts
import * as Amplitude from "@amplitude/analytics-browser";
import { Trace } from "@priemskiyyy/trace";
import { amplitude, identityPlugin } from "@priemskiyyy/trace-amplitude";
import { events } from "src/events";

await Amplitude.init("amplitude_api_key", { optOut: true }).promise;

export const trace = new Trace({
  events,
  destinations: {
    product: amplitude({
      sdk: Amplitude,
      Identify: Amplitude.Identify,
      plugin: identityPlugin(),
    }),
  },
});
```

Correct:

```ts
import * as Amplitude from "@amplitude/analytics-browser";
import { Trace } from "@priemskiyyy/trace";
import { amplitude, identityPlugin } from "@priemskiyyy/trace-amplitude";
import { events } from "src/events";

await Amplitude.init("amplitude_api_key", { optOut: true }).promise;

const plugin = identityPlugin();

Amplitude.add(plugin);

export const trace = new Trace({
  events,
  destinations: {
    product: amplitude({
      sdk: Amplitude,
      Identify: Amplitude.Identify,
      plugin,
    }),
  },
});
```

The types require a plugin but cannot see whether Amplitude set it up. A plugin never added, or added to another SDK instance such as a `createInstance()`, leaves the destination failing `NOT_INITIALIZED`, or calls filed under whichever user Amplitude holds when it processes them. Source: README.md#create-a-trace.

### HIGH: Calling `init` again or `remove(plugin)` while Trace runs

Wrong:

```ts
import * as Amplitude from "@amplitude/analytics-browser";
import { trace } from "src/trace";

export const handleSignOut = async () => {
  trace.user(null);
  await Amplitude.init("amplitude_api_key", { optOut: true }).promise;
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleSignOut = () => {
  trace.user(null);
};
```

A second `init()` or a `remove()` takes the plugin out, and every later event fails with `NOT_INITIALIZED`. An anonymous call Amplitude already held is then filed under whichever user it holds, which can be the next one, so call `init` once, keep the plugin added, and let `trace.user(null)` reset Amplitude. Source: README.md#create-a-trace.

### HIGH: Not awaiting `init`

Wrong:

```ts
import * as Amplitude from "@amplitude/analytics-browser";
import { identityPlugin } from "@priemskiyyy/trace-amplitude";

Amplitude.init("amplitude_api_key", { autocapture: false, optOut: true });

const plugin = identityPlugin();

Amplitude.add(plugin);
```

Correct:

```ts
import * as Amplitude from "@amplitude/analytics-browser";
import { identityPlugin } from "@priemskiyyy/trace-amplitude";

await Amplitude.init("amplitude_api_key", { autocapture: false, optOut: true })
  .promise;

const plugin = identityPlugin();

Amplitude.add(plugin);
```

Without awaiting the promise, `trace.start()` runs before Amplitude knows its device. The destination then fails `NOT_INITIALIZED`, and its events wait until another `trace.start()`. Source: README.md#behavior.

### HIGH: Initializing opted in under a consent gate

Wrong:

```ts
import * as Amplitude from "@amplitude/analytics-browser";

await Amplitude.init("amplitude_api_key").promise;
```

Correct:

```ts
import * as Amplitude from "@amplitude/analytics-browser";

await Amplitude.init("amplitude_api_key", { optOut: true }).promise;
```

Without `optOut: true`, Amplitude's autocapture, sessions and attribution run before the visitor answers. Source: README.md#consent.

### MEDIUM: The browser `init` signature on React Native

`Amplitude.init(key, { optOut: true })` on React Native passes the options as the user id. Use `Amplitude.init(key, undefined, { optOut: true })`. Source: README.md#create-a-trace.

### MEDIUM: Calling `setUserId`, `reset` or `identify` on the SDK

These move Amplitude's user behind Trace's back. Use `trace.user` and `trace.traits`, and reset the SDK yourself only before `trace.start()` when nobody is signed in. When somebody else is, `heldUser: "reset"` on the Trace does it. Source: priemskiyyy/trace:docs/users.md#after-a-reload.

## Completion

- After `trace.start()`, read `trace.destination("product").status.get()`: its state is `ready`. If it is `failed` with `NOT_INITIALIZED`, await the promise of `init` and start again. Also check that one `identityPlugin()` was added to the SDK you pass as `sdk`.
- Hide the page after tracking an event: `trace.flush()` answers `flushed` for this destination once the uploads succeed. If it answers `failed`, read its error for the refused upload. If it answers `timeout`, the uploads had not finished in time, which proves nothing either way: flush again with a longer `timeout`. If it answers `not-ready`, the destination did not open, as the item above checks.
- Run `grep -rnE "\.(init|remove|setUserId|reset|identify|setOptOut)\(" src`: only the one awaited `init` matches, and it passes `optOut: true` when consent gates the destination. Replace any other match with the Trace's own call, or delete it.
