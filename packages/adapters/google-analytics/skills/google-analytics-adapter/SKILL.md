---
name: google-analytics-adapter
description: "Use when sending Trace (@priemskiyyy/trace) events to Google Analytics 4 on the web with @priemskiyyy/trace-google-analytics: googleAnalytics({ sdk: window.gtag, measurement: { id }, map: ga4(events, mappings) }), mapping every declared event to a GA4 event or null, satisfies Ga4Event and Ga4Item, items only on the 14 ecommerce events, flat parameters and context, reserved and invalid names dropped as provider-filtered, timestamp unsupported, the ga-disable switch for consent, user_id and user_properties through config update, a plain page config wiping the user, send_page_view, page views, and trace-firebase on Firebase pages. Not for Firebase or React Native."
metadata:
  purpose: "Teach the GA4 destination: the page loads gtag.js opted out, a ga4() map typed by the registry turns each event into a GA4 event or keeps it out, Google's rules are enforced and reported as losses rather than silently broken, and identity and consent go to this one measurement only."
  type: core
  library: "@priemskiyyy/trace-google-analytics"
  library_version: "0.1.0"
sources:
  - src/googleAnalytics.ts
  - src/ga4.ts
  - src/types/Ga4Event.ts
  - src/types/Ga4Item.ts
  - README.md
  - priemskiyyy/trace:docs/adapters/google-analytics.md
requires:
  - "@priemskiyyy/trace#trace-runtime"
  - "@priemskiyyy/trace#gate-consent"
  - "@priemskiyyy/trace#declare-events"
---

# Google Analytics 4

This skill builds on `@priemskiyyy/trace#trace-runtime`, `@priemskiyyy/trace#gate-consent` and `@priemskiyyy/trace#declare-events`; read them first. `@priemskiyyy/trace-google-analytics` sends each event as one `gtag("event", name, parameters)` to one GA4 web measurement. You pass the `gtag` function your page's Google tag defined, the measurement id, and a map typed by your registry that turns each event into the GA4 event you choose. On a page where the Firebase SDK runs, use `@priemskiyyy/trace-firebase` instead; on React Native, `@priemskiyyy/trace-firebase-react-native`.

## Setup

The Google tag, opted out until consent is granted:

```html
<script
  async
  src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXX"
></script>
<script>
  window["ga-disable-G-XXXXXXX"] = true;
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    dataLayer.push(arguments);
  }
  gtag("js", new Date());
  gtag("config", "G-XXXXXXX", { send_page_view: false });
</script>
```

```ts
// src/trace.ts
/// <reference types="gtag.js" />
import { Trace } from "@priemskiyyy/trace";
import type { Ga4Event } from "@priemskiyyy/trace-google-analytics";
import { ga4, googleAnalytics } from "@priemskiyyy/trace-google-analytics";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: {
    web: googleAnalytics({
      sdk: window.gtag,
      measurement: { id: "G-XXXXXXX" },
      map: ga4(events, {
        "App Opened": () => null,
        "Search Performed": ({ properties }) =>
          ({
            name: "search",
            parameters: { search_term: properties.query },
          }) satisfies Ga4Event,
        "Checkout Started": ({ properties }) =>
          ({
            name: "begin_checkout",
            parameters: {
              value: properties.value,
              currency: properties.currency,
            },
          }) satisfies Ga4Event,
      }),
    }),
  },
  consent: { web: ["analytics"] },
});
```

gtag.js is not an npm package: add `@types/gtag.js` as a dev dependency to type `window.gtag`; the reference line stands in for a tsconfig `types` entry. Opening the destination reads nothing, because `gtag` queues every command in `dataLayer` until gtag.js loads.

## Core Patterns

### Map every declared event, or keep it out

`ga4(events, mappings)` takes one mapping per declared event, typed by that event's properties: a newly declared event does not compile until it is mapped or answered `null`. A mapping receives the frozen, sanitized event and answers `{ name, parameters, items? }` synchronously, or `null` to keep the event from GA4 as `dropped: provider-filtered`. A mapping that throws fails the event. `name` suggests GA4's recommended events (`purchase`, `login`, `sign_up` and the rest) and accepts any other; it is sent as it is, never converted. `parameters` holds flat values only: text, numbers, booleans or `null`.

### End each answer with `satisfies`

```ts
import { event } from "@priemskiyyy/trace";
import type { Ga4Event, Ga4Item } from "@priemskiyyy/trace-google-analytics";
import { ga4 } from "@priemskiyyy/trace-google-analytics";

const events = {
  "Order Completed": event<{
    orderId: string;
    total: number;
    currency: string;
    lines: { sku: string; name: string; price: number; quantity: number }[];
  }>(),
};

export const map = ga4(events, {
  "Order Completed": ({ properties }) =>
    ({
      name: "purchase",
      parameters: {
        transaction_id: properties.orderId,
        value: properties.total,
        currency: properties.currency,
      },
      items: properties.lines.map(
        (line) =>
          ({
            item_id: line.sku,
            item_name: line.name,
            price: line.price,
            quantity: line.quantity,
          }) satisfies Ga4Item,
      ),
    }) satisfies Ga4Event,
});
```

TypeScript does not check extra fields in an object an arrow function returns, so a misspelled `item` still compiles without `satisfies Ga4Event`; an item built in its own callback, like `.map()`'s, needs its own `satisfies Ga4Item`. At runtime the adapter reads only `name`, `parameters` and `items`.

### Know what GA4 receives and what it refuses

| Trace       | GA4                                                                                                                                                                                                   |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| name        | the mapping's `name`; one breaking GA4's naming rule or reserved on web streams (`session_start`, `first_visit`, `error` and others) drops the event as `provider-filtered`, with `invalid` at `name` |
| properties  | the mapping's `parameters` and `items`                                                                                                                                                                |
| context     | event parameters under the mapping's; a key already used is `omitted`; a nested value is `unsupported`                                                                                                |
| `items`     | only on the 14 ecommerce events (`purchase`, `begin_checkout`, `add_to_cart` and the rest); on any other event, `unsupported` at `items`                                                              |
| `id`        | not sent: GA4 has no deduplication id for web events                                                                                                                                                  |
| `timestamp` | not sent: every `submitted` outcome carries `{ path: "timestamp", reason: "unsupported" }`                                                                                                            |

Fields gtag.js would read as its own settings, such as `user_id`, `client_id`, `send_to` or `transport_url`, are `omitted` wherever they appear, so no mapping or context can move an event to another user, host or property. Keep context meant for GA4 flat, such as `{ app_version }` rather than `{ app: { version } }`. Evidence is `sdk-call-returned`, and there is no flush.

### Identity and consent go to this measurement only

- A user is `gtag("config", id, { update: true, user_id })`, traits `user_properties` the same way, with `null` for a removed trait; a sign-out sets the user id and every user property sent to `null`. GA4 has no groups, so `trace.group` does nothing here. gtag.js keeps its client id after a sign-out.
- A user id or trait GA4 would ignore or cut is left out and reported as `identity step unsupported`.
- Consent flips gtag.js's own `window["ga-disable-<id>"]` switch both ways. Trace never sends `gtag("consent", ...)` or `gtag("set", ...)`: consent mode belongs to your consent platform.

### Track page views through Trace

Keep `send_page_view: false` in the page's `config` and track a declared page view event, mapped to `page_view`, from your router. `page_view` is not reserved, because single-page applications send it themselves. Send later page views as events, never as another plain `config`.

## Common Mistakes

### CRITICAL: A plain `config` after a user was set

Wrong: `gtag("config", "G-XXXXXXX", { page_path: location.pathname })` on every route change. A plain `config` replaces the measurement's settings, so the user id and user properties Trace set are gone from every later event until the next change of user. Correct: track page views as events, mapped to `page_view`, and send `config` once from the snippet. Source: README.md#behavior.

### HIGH: The opt-out switch set too late

`window["ga-disable-G-XXXXXXX"] = true` after the snippet's first `gtag()` call, or not at all, lets gtag.js send the first page view and session before the visitor answers. Set it before any `gtag()` call when consent gates the destination. Source: README.md#consent.

### HIGH: Answers without `satisfies Ga4Event`

Without it, `{ name: "purchase", item: [...] }` compiles and GA4 receives a purchase with no items, because the adapter reads only `items`. End every answer with `satisfies Ga4Event`, and items built in a callback with `satisfies Ga4Item`. Source: README.md#options.

### HIGH: Nested context or parameters

gtag.js flattens a nested value to `[object Object]`, so the adapter leaves it out as `unsupported`: `trace.context({ app: { version: "2.4.0" } })` never reaches GA4. Use flat keys. Source: README.md#how-an-event-is-mapped.

### MEDIUM: Page views counted twice

The tag's `config` sends a `page_view` unless `send_page_view` is `false`; tracking page views through Trace as well doubles them. Source: README.md#behavior.

### MEDIUM: This adapter on a Firebase page

The Firebase SDK replaces `window.gtag` with a wrapper that can let a user id set after an event reach gtag.js before that event. Use `@priemskiyyy/trace-firebase` there, and never register both over one measurement. Source: README.md#behavior.

## Completion

- Every declared event has a mapping that ends with `satisfies Ga4Event`, or answers `null`.
- The tag starts with `ga-disable-<id>` set and `send_page_view: false`, and sends `config` once.
- Receipts show no unexpected `invalid` name or `unsupported` context losses for this destination.
