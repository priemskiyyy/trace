---
name: google-analytics-adapter
description: "Use when sending Trace (@priemskiyyy/trace) events to Google Analytics 4 on the web with `@priemskiyyy/trace-google-analytics`: loading the Google tag opted out until consent, mapping each declared event to a GA4 event or keeping it out, ecommerce items, flat parameters and context, names and fields GA4 refuses, identifying users, and tracking page views without counting them twice. Not for pages where the Firebase SDK runs, or React Native (@priemskiyyy/trace-firebase, @priemskiyyy/trace-firebase-react-native)."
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

Read `@priemskiyyy/trace#trace-runtime`, `@priemskiyyy/trace#gate-consent` and `@priemskiyyy/trace#declare-events` first: this skill builds on them.

## Rules

- Load the Google tag opted out, with the `ga-disable` switch set before the first `gtag()` call, and send its `config` once without a page view (Setup).
- Map every declared event to a GA4 event or `null`, and end each answer with `satisfies Ga4Event` (Map every declared event to a GA4 event or null).
- Keep context and parameters flat (Keep context flat for GA4).
- Track page views as a declared event mapped to `page_view`, never as another plain `config` (Track page views through the Trace).
- Identify users and gate consent through the Trace, and leave consent mode to your consent platform (Identify users and gate this measurement through the Trace).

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
        "Page Viewed": ({ properties }) =>
          ({
            name: "page_view",
            parameters: { page_location: properties.url },
          }) satisfies Ga4Event,
      }),
    }),
  },
  consent: { web: ["analytics"] },
});
```

`@priemskiyyy/trace-google-analytics` sends each event as one `gtag("event", name, parameters)` to one GA4 web measurement. You pass the `gtag` function your page's Google tag defined, the measurement id, and a map typed by your registry that turns each event into the GA4 event you choose.

- gtag.js is not an npm package: add `@types/gtag.js` as a dev dependency to type `window.gtag`. The reference line stands in for a tsconfig `types` entry.
- Opening the destination reads nothing, because `gtag` queues every command in `dataLayer` until gtag.js loads.
- On a page where the Firebase SDK runs, use `@priemskiyyy/trace-firebase` instead. On React Native, use `@priemskiyyy/trace-firebase-react-native`.

## Core Patterns

### Map every declared event to a GA4 event or null

Use this for every event in the registry, including the ones GA4 should not receive.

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

- `ga4(events, mappings)` takes one mapping per declared event, typed by that event's properties. A newly declared event does not compile until it is mapped or answered `null`, as `App Opened` is in Setup.
- A mapping receives the frozen, sanitized event and answers `{ name, parameters, items? }` synchronously. An answer of `null` keeps the event from GA4 as `dropped: provider-filtered`, and a mapping that throws fails the event.
- `name` suggests GA4's recommended events, such as purchase, login and sign_up, and accepts any other. It is sent as it is, never converted. `parameters` holds flat values only: text, numbers, booleans or `null`.
- End each answer with `satisfies Ga4Event`, and an item built in its own callback, like the one `.map()` builds, with `satisfies Ga4Item`. TypeScript does not check extra fields in an object an arrow function returns, and at runtime the adapter reads only `name`, `parameters` and `items`.

### Keep context flat for GA4

Use this for any context or parameter that GA4 should receive.

```ts
import { trace } from "src/trace";

trace.context({ app_version: "2.4.0" });
```

| Trace                                                                           | What GA4 receives                                                                                                                                                                                        |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| name                                                                            | the mapping's `name`. A name breaking GA4's naming rule, or reserved on web streams, such as `session_start`, `first_visit` or `error`, drops the event as `provider-filtered`, with `invalid` at `name` |
| properties                                                                      | the mapping's `parameters` and `items`                                                                                                                                                                   |
| context                                                                         | event parameters, under the mapping's. A key already used is `omitted`, and a nested value is `unsupported`                                                                                              |
| `items`                                                                         | sent only on the 14 ecommerce events, such as `purchase`, `begin_checkout` and `add_to_cart`. On any other event, `unsupported` at `items`                                                               |
| `id`                                                                            | not sent: GA4 has no deduplication id for web events                                                                                                                                                     |
| `timestamp`                                                                     | not sent: every `submitted` outcome carries `{ path: "timestamp", reason: "unsupported" }`                                                                                                               |
| a gtag.js setting, such as `user_id`, `client_id`, `send_to` or `transport_url` | `omitted` wherever it appears, so no mapping or context can move an event to another user, host or property                                                                                              |

- Keep context meant for GA4 flat, such as `{ app_version }` rather than `{ app: { version } }`.
- Evidence is `sdk-call-returned`, and there is no flush.

### Track page views through the Trace

Use this in a single-page application, from the router's navigation listener.

```ts
import { trace } from "src/trace";

export const handleRouteChange = () => {
  trace.track("Page Viewed", { url: window.location.href });
};
```

- Keep `send_page_view: false` in the page's `config`, and map the declared page view event to `page_view`, as in Setup.
- `page_view` is not reserved, because single-page applications send it themselves.
- Send later page views as events, never as another plain `config`.

### Identify users and gate this measurement through the Trace

Use this at sign-in, on a trait change, at sign-out and when consent changes; the calls reach only this measurement.

```ts
import { trace } from "src/trace";

type SignedInUser = { id: string; plan: string };

export const handleSignIn = (user: SignedInUser) => {
  trace.user({ id: user.id, traits: { plan: user.plan } });
};

export const handleSignOut = () => {
  trace.user(null);
};
```

| Trace                        | What gtag.js receives                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| a user                       | `gtag("config", id, { update: true, user_id })`                                      |
| traits                       | `user_properties` the same way, with `null` for a removed trait                      |
| sign-out                     | the user id and every user property sent, set to `null`; gtag.js keeps its client id |
| a group                      | nothing: GA4 has no groups, so `trace.group` does nothing here                       |
| consent granted or withdrawn | gtag.js's own `window["ga-disable-<id>"]` switch, flipped both ways                  |

- A user id or trait GA4 would ignore or cut is left out and reported as `identity step unsupported`.
- Trace never sends the `consent` or `set` command to gtag: consent mode belongs to your consent platform.

## Common Mistakes

### CRITICAL: A plain `config` after a user was set

Wrong:

```ts
/// <reference types="gtag.js" />

export const handleRouteChange = () => {
  window.gtag("config", "G-XXXXXXX", { page_path: window.location.pathname });
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleRouteChange = () => {
  trace.track("Page Viewed", { url: window.location.href });
};
```

A plain `config` replaces the measurement's settings, so the user id and user properties Trace set are gone from every later event until the next change of user. Track page views as events mapped to `page_view`, and send `config` once from the snippet. Source: README.md#behavior.

### HIGH: The opt-out switch set too late

Wrong:

```html
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    dataLayer.push(arguments);
  }
  gtag("js", new Date());
  gtag("config", "G-XXXXXXX", { send_page_view: false });
  window["ga-disable-G-XXXXXXX"] = true;
</script>
```

Correct:

```html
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

Set after the snippet's first `gtag()` call, or not at all, the switch lets gtag.js send the session, and the first page view when `config` sends one, before the visitor answers. Set it before any `gtag()` call when consent gates the destination. Source: README.md#consent.

### HIGH: Answers without `satisfies Ga4Event`

Wrong:

```ts
import { event } from "@priemskiyyy/trace";
import { ga4 } from "@priemskiyyy/trace-google-analytics";

const events = {
  "Order Completed": event<{ orderId: string; skus: string[] }>(),
};

export const map = ga4(events, {
  "Order Completed": ({ properties }) => ({
    name: "purchase",
    parameters: { transaction_id: properties.orderId },
    item: properties.skus.map((sku) => ({ item_id: sku })),
  }),
});
```

Correct:

```ts
import { event } from "@priemskiyyy/trace";
import type { Ga4Event, Ga4Item } from "@priemskiyyy/trace-google-analytics";
import { ga4 } from "@priemskiyyy/trace-google-analytics";

const events = {
  "Order Completed": event<{ orderId: string; skus: string[] }>(),
};

export const map = ga4(events, {
  "Order Completed": ({ properties }) =>
    ({
      name: "purchase",
      parameters: { transaction_id: properties.orderId },
      items: properties.skus.map((sku) => ({ item_id: sku }) satisfies Ga4Item),
    }) satisfies Ga4Event,
});
```

Without `satisfies Ga4Event`, the misspelled `item` compiles, and GA4 receives a purchase with no items because the adapter reads only `items`. Source: README.md#options.

### HIGH: Nested context or parameters

Wrong:

```ts
import { trace } from "src/trace";

trace.context({ app: { version: "2.4.0" } });
```

Correct:

```ts
import { trace } from "src/trace";

trace.context({ app_version: "2.4.0" });
```

gtag.js flattens a nested value to `[object Object]`, so the adapter leaves it out as `unsupported`, and it never reaches GA4. Use flat keys. Source: README.md#how-an-event-is-mapped.

### MEDIUM: Page views counted twice

The tag's `config` sends a `page_view` unless `send_page_view` is false. Tracking page views through Trace as well doubles them. Source: README.md#behavior.

### MEDIUM: This adapter on a Firebase page

The Firebase SDK replaces `window.gtag` with a wrapper that can let a user id set after an event reach gtag.js before that event. Use `@priemskiyyy/trace-firebase` there, and never register both over one measurement. Source: README.md#behavior.

## Completion

- Run `tsc --noEmit`: it passes. Every mapping in the `ga4` map ends with `satisfies Ga4Event` or answers `null`. If a newly declared event fails to compile, map it or answer `null`.
- Open the page source: the snippet sets the `ga-disable` switch before its first `gtag()` call. It sends `config` once, with `send_page_view: false`. If not, move the switch up, and send later page views through the Trace.
- Track an event and read its receipt: this destination's outcome carries no unexpected `invalid` name or `unsupported` context loss. If it does, rename the GA4 event or flatten the context.
