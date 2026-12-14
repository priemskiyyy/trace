---
name: declare-events
description: "Use when declaring the analytics events an application tracks with Trace (@priemskiyyy/trace): the events registry, event(), event<TProperties>() and event(schema) with Zod, Valibot or ArkType, what happens to an event its schema refuses, naming events, typing user traits and group traits with schema.traits and schema.groups, and deriving types with EventName, EventProperties and TrackedEventOf instead of casting. Not for tracking, routing or receipts (trace-runtime) or the GA4 name mapping (google-analytics-adapter)."
metadata:
  purpose: "Teach how to declare every event once in a typed registry, so names and properties are checked at compile time, untrusted data is validated by a synchronous Standard Schema, and every other type is derived from the registry instead of being cast or written twice."
  type: core
  library: "@priemskiyyy/trace"
  library_version: "0.1.0"
sources:
  - src/utils/event.ts
  - src/types/EventName.ts
  - src/types/TrackedEventOf.ts
  - src/types/TraceSchema.ts
  - src/utils/internal/schema/validateWithSchema.ts
  - priemskiyyy/trace:docs/events.md
  - priemskiyyy/trace:docs/configuration.md
  - priemskiyyy/trace:docs/privacy.md
requires: []
---

# Declaring events

Every event an application tracks is declared once, in one plain object whose keys are the event names. `track` accepts only those names, each with the properties its declaration types, so a misspelled name or a missing property is a compile error. The Trace is constructed from this registry; read trace-runtime next for tracking itself.

## Setup

```ts
// src/events.ts
import { event } from "@priemskiyyy/trace";
import { z } from "zod";

export const events = {
  "App Opened": event(),
  "Search Performed": event<{ query: string }>(),
  "Checkout Started": event(
    z.object({
      cart: z.object({ id: z.string() }),
      value: z.number().nonnegative(),
      currency: z.enum(["EUR", "USD"]),
    }),
  ),
};
```

```ts
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { events } from "src/events";

const trace = new Trace({ events, destinations: { console: console() } });

trace.track("App Opened");
trace.track("Search Performed", { query: "shoes" });
trace.track("Checkout Started", {
  cart: { id: "cart_1" },
  value: 49.5,
  currency: "EUR",
});
```

Keep the registry in its own module so the Trace, tests and type helpers import the same object. The constructor throws `TraceError` `INVALID_CONFIGURATION` when `events` is not a plain object or declares an event under the empty name.

## Core Patterns

### Choose a declaration per event

| Declaration            | `track` takes           | Checked when it is tracked                                                       |
| ---------------------- | ----------------------- | -------------------------------------------------------------------------------- |
| `event()`              | no properties           | that nothing, or a plain object, was given                                       |
| `event<TProperties>()` | `TProperties`           | the same: that nothing, or a plain object, was given                             |
| `event(schema)`        | the schema's input type | the schema validates them synchronously, and its output is what destinations get |

A type argument costs nothing at runtime and types every call site. A schema also refuses what TypeScript cannot see: data from a server or a form, a value out of range, a string outside a list. Mix both in one registry. `event(schema)` takes any [Standard Schema](https://standardschema.dev) validator, such as Zod, Valibot or ArkType; the core depends on none of them.

### Validate data you do not control with a schema

```ts
import { trace } from "src/trace";

export const trackCheckout = (cart: { id: string; total: number }) => {
  const receipt = trace.track("Checkout Started", {
    cart: { id: cart.id },
    value: cart.total,
    currency: "EUR",
  });

  const status = receipt.status.get();

  if (status.state === "dropped" && status.reason === "invalid") {
    console.warn("Checkout Started was refused", status.issues);
  }
};
```

An event its schema refuses is dropped at once, before `track` returns, as `invalid` with `issues`: each a dotted `path` (empty for the properties as a whole) and the schema's own `message`. It reaches no destination, no `trace.events` listener and no buffer. A schema that throws, or whose output is not a plain object, drops the event the same way. The schema's output, defaults and transforms applied, is what every destination, the `events` stream and a `defaults.to` function see; Trace then sanitizes that output and never runs the schema again.

Consent is checked first: an event that every destination it could reach refuses by consent is dropped as `consent` before its schema runs.

### Type user traits and group traits

```ts
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { z } from "zod";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: { console: console() },
  schema: {
    traits: { plan: z.enum(["free", "pro", "team"]), seats: z.number().int() },
    groups: {
      workspace: { plan: z.enum(["free", "team"]), seats: z.number().int() },
    },
  },
});

trace.user({ id: "user_42", traits: { plan: "pro", seats: 3 } });
trace.group("workspace", { id: "workspace_1", traits: { plan: "team" } });
```

`schema.traits` is one validator per trait, and `schema.groups` one record of validators per group type. With them, `user()`, `traits()` and `group()` are typed, a trait key the schema does not declare is refused, and `group()` accepts only the declared types. An invalid value or an undeclared key costs only itself: the rest of the call applies, and the diagnostic `traits refused` names its path, such as `traits.seats`. A group type the schema does not declare is refused as `group refused`. identify-users covers what those calls do.

### Derive types from the registry

```ts
import type { EventName, TrackedEventOf } from "@priemskiyyy/trace";
import { events } from "src/events";
import { trace } from "src/trace";

type AppEvents = typeof events;

export const trackedOnLanding = [
  "App Opened",
  "Search Performed",
] satisfies EventName<AppEvents>[];

export const handleTrackedEvent = (event: TrackedEventOf<AppEvents>) => {
  if (event.name === "Checkout Started") {
    console.log(event.properties.cart.id, event.properties.currency);
  }
};

trace.events.subscribe(handleTrackedEvent);
```

| Type                                                   | What it is                                                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `EventName<typeof events>`                             | The declared names                                                                                  |
| `EventProperties<(typeof events)["Checkout Started"]>` | The properties one event carries once parsed: its schema's output, or its type argument             |
| `TrackedEventOf<typeof events>`                        | The union of accepted events, discriminated by `name`, as `trace.events` and `defaults.to` see them |

Narrowing on `event.name` types `event.properties` for that event. Never write those shapes a second time.

### Name events the way dashboards show them

The key is the name, and any non-empty string works: `"Checkout Started"` and `"checkout_started"` are both fine. Providers receive it unchanged; a name a provider refuses or reserves is reported on the receipt as a loss or a skipped event, never renamed on the quiet. The exceptions are Google Analytics and Firebase, whose adapters take a map from each declared event to a GA4 event. For a generated Ampli tracking plan, `fromAmpli` from `@priemskiyyy/trace-ampli` builds the registry from the generated classes.

## Common Mistakes

### HIGH: A schema that validates asynchronously

Wrong:

```ts
import { event } from "@priemskiyyy/trace";
import { z } from "zod";

export const events = {
  "Coupon Applied": event(
    z.object({ code: z.string() }).refine(async ({ code }) => code.length > 0),
  ),
};
```

Correct:

```ts
import { event } from "@priemskiyyy/trace";
import { z } from "zod";

export const events = {
  "Coupon Applied": event(
    z.object({ code: z.string() }).refine(({ code }) => code.length > 0),
  ),
};
```

`track` is synchronous, so a schema that answers with a promise drops every one of its events as `invalid` with the issue "The schema validated asynchronously; event schemas must validate synchronously." Source: src/utils/internal/schema/validateWithSchema.ts.

### HIGH: Building event names at runtime or casting them

Wrong:

```ts
import type { EventName } from "@priemskiyyy/trace";
import { events } from "src/events";
import { trace } from "src/trace";

export const trackScreen = (screen: string) => {
  trace.track(`${screen} Viewed` as EventName<typeof events>);
};
```

Correct:

```ts
import { event, Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";

const trace = new Trace({
  events: { "Screen Viewed": event<{ screen: string }>() },
  destinations: { console: console() },
});

export const trackScreen = (screen: string) => {
  trace.track("Screen Viewed", { screen });
};
```

A cast moves the check to runtime, where a name the registry does not declare is dropped as `invalid` with the issue `Trace has no event named "..."`, and no destination receives it. Declare one event and put the part that varies in its properties. Source: docs/events.md#names-trace-does-not-know.

### HIGH: One object schema for `schema.traits`

Wrong: `schema: { traits: z.object({ plan: z.string() }) }`. Correct: `schema: { traits: { plan: z.string() } }`. Each trait, and each group trait of a type, has its own validator, so one bad value costs only that trait. Source: src/types/TraceSchema.ts.

### HIGH: Dates, maps and class instances in properties

A `Date` reaches every destination as its ISO string with a `coerced` loss, an invalid `Date`, `NaN`, a function or a symbol is removed as `invalid`, and a `Map`, a `Set` or a class instance is removed as `unsupported`. This also applies to a schema's output, such as `z.coerce.date()`. Declare the property as the string or number the provider stores, and convert it where you track. Source: docs/privacy.md#values-that-are-not-plain-data.

### MEDIUM: A type argument for data from outside

`event<{ value: number }>()` checks only that a plain object arrived. A value from an API response or a form that breaks the type still reaches every destination. Declare such events with a schema. Source: docs/events.md#three-ways-to-declare-an-event.

### MEDIUM: Renaming events per provider in code

Branching on the destination to send `checkout_started` to one provider and `Checkout Started` to another splits the tracking plan. Declare one name; GA4 and Firebase are the only adapters that map names, through `ga4()`. Source: docs/events.md#names.

## Completion

- `tsc` refuses `trace.track` with an undeclared name or a missing property for every event in the registry.
- A refused event's receipt is `dropped` with `reason: "invalid"` and the issues, and the `event dropped` diagnostic shows it.
- No `as` cast or hand-written copy of an event's shape exists outside the registry.
