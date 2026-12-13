---
name: amplitude-adapter
description: "Use when sending Trace (@priemskiyyy/trace) events to Amplitude in the browser or React Native with @priemskiyyy/trace-amplitude: amplitude({ sdk, Identify, plugin }), awaiting init(...).promise with optOut, adding identityPlugin() once after init, one plugin per SDK, remove() or a second init taking the plugin out and events failing NOT_INITIALIZED, the React Native init signature, insert_id and time, traits through Identify, groups and best-effort leaving, flush reading upload results, and native for unwrapped features. Not for the Ampli wrapper (trace-ampli) or the Node SDK (track-on-server)."
metadata:
  purpose: "Teach the Amplitude destination: the app initializes Amplitude opted out, adds one identity plugin after init so each call is filed under the user and device it was tracked with, passes the SDK, its Identify class and the plugin, and never re-inits or removes the plugin while Trace is running."
  type: core
  library: "@priemskiyyy/trace-amplitude"
  library_version: "0.1.0"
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

This skill builds on `@priemskiyyy/trace#trace-runtime`, `@priemskiyyy/trace#gate-consent` and `@priemskiyyy/trace#identify-users`; read them first. `@priemskiyyy/trace-amplitude` sends each event as one Amplitude `track` with its id as `insert_id` and its time as `time`, for `@amplitude/analytics-browser` 2.45+ and `@amplitude/analytics-react-native` 1.10+. It imports no SDK. Amplitude fills in a call's user and device only when its timeline processes the call, so a plugin you add files each call under the user and device it was tracked with.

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

Until Amplitude has set up the plugin and knows its device, `trace.start()` fails the destination with `TraceError` `NOT_INITIALIZED`: await `init(...).promise`, add the plugin, then call `trace.start()` (again). On React Native, import the SDK from `@amplitude/analytics-react-native`; its `init` takes the user id second: `Amplitude.init("amplitude_api_key", undefined, { optOut: true })`.

## Core Patterns

### Keep exactly one plugin, added once, for as long as Trace runs

Create one plugin per SDK and add it after `init` finished. Amplitude keeps one plugin per name, so a second `identityPlugin()` on the same SDK is never set up and a destination given it fails with `NOT_INITIALIZED`; destinations over the same SDK would share one plugin, but one SDK belongs under one destination anyway. The module namespace and each `createInstance()` are different SDKs: add the plugin to the one you pass as `sdk`. Amplitude takes the plugin out on `remove()` and on every later `init()`; from then until it is added again, each event and each trait or group change fails with `NOT_INITIALIZED` rather than going out under whichever user Amplitude holds.

### Know how events and identity are mapped

| Trace              | Amplitude                                                                          |
| ------------------ | ---------------------------------------------------------------------------------- |
| `name`             | the event type, unchanged                                                          |
| `properties`       | `event_properties`                                                                 |
| `context`          | `event_properties` too, under the event's own; a shadowed key is an `omitted` loss |
| `id`               | `insert_id`: Amplitude ignores a repeat from the same device for 7 days            |
| `timestamp`        | `time`                                                                             |
| a user             | `setUserId(id)`                                                                    |
| traits             | one `Identify` per change: `unset` per removed trait, `set` per value              |
| a group            | `setGroup(type, id)`, its traits a `groupIdentify(type, id, identify)`             |
| leaving a group    | `setGroup(type, [])`, best effort: Amplitude documents no way to leave             |
| sign-out or switch | `reset()`, which clears the user id and starts a new device id                     |

A property value over 1,024 characters is sent for Amplitude to cut and reported `truncated`; an object past the 40th layer is left out as `unsupported`. A trait `Identify` would refuse, or one holding a string over 1,024 characters, is left out whole and reported as `identity step unsupported`.

### Flush to learn whether uploads succeeded

`track` answers `submitted` with `sdk-call-returned` once Amplitude took the call; the upload happens later. `trace.flush()` calls Amplitude's `flush()` and waits for the upload of every event this destination handed over: `flushed` when Amplitude accepted all of them, and `failed` with `TraceError` `DELIVERY_FAILED` when any upload since the last answered flush got a non-2xx status or rejected. Flush when the page hides or the app goes to the background.

### Gate Amplitude's own collection

Initialize with `optOut: true` when the destination is gated. Trace calls `setOptOut(false)` once every purpose is granted and `setOptOut(true)` when one is withdrawn; Amplitude keeps the setting across page loads. Autocapture, sessions and attribution are Amplitude's own and run outside Trace's gate, so configure them in `init`.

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

Correct: `const plugin = identityPlugin(); Amplitude.add(plugin);` after `init`, then pass that `plugin`, as in Setup. The types require a plugin but cannot see whether Amplitude set it up: one never added, or added to another SDK instance such as a `createInstance()`, leaves the destination failing `NOT_INITIALIZED`, or calls filed under whichever user Amplitude holds when it processes them. Source: README.md#create-a-trace.

### HIGH: Calling `init` again or `remove(plugin)` while Trace runs

A second `init()` or a `remove()` takes the plugin out, and every later event fails with `NOT_INITIALIZED`. An anonymous call Amplitude already held is then filed under whichever user it holds, which can be the next one. Call `init` once and keep the plugin added. Source: README.md#create-a-trace.

### HIGH: Not awaiting `init`

`Amplitude.init(...)` without awaiting `.promise` lets `trace.start()` run before Amplitude knows its device, so the destination fails `NOT_INITIALIZED` and its events wait until another `trace.start()`. Await the promise, then add the plugin and start. Source: README.md#behavior.

### HIGH: Initializing opted in under a consent gate

Without `optOut: true`, Amplitude's autocapture, sessions and attribution run before the visitor answers. Source: README.md#consent.

### MEDIUM: The browser `init` signature on React Native

`Amplitude.init(key, { optOut: true })` on React Native passes the options as the user id. Use `Amplitude.init(key, undefined, { optOut: true })`. Source: README.md#create-a-trace.

### MEDIUM: Calling `setUserId`, `reset` or `identify` on the SDK

These move Amplitude's user behind Trace's back. Use `trace.user` and `trace.traits`, and reset the SDK yourself only before `trace.start()` when nobody is signed in. Source: priemskiyyy/trace:docs/users.md#after-a-reload.

## Completion

- `init` is awaited once with `optOut: true` when gated, and one `identityPlugin()` is added to the same SDK before `trace.start()`.
- The destination's status is `ready`, and `trace.flush()` answers `flushed` for it once uploads succeed.
- No application code calls Amplitude's `init` a second time, `remove`, `setUserId`, `reset` or `setOptOut`.
