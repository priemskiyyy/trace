# Routing and context

## Route events per destination

Use it when destinations should not all receive every event.

```ts
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { http } from "@priemskiyyy/trace-http";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: {
    backend: http({ request: async () => {} }),
    console: console(),
  },
  defaults: {
    to: (event) => {
      if (event.name === "Checkout Started" && event.properties.value >= 100) {
        return ["backend", "console"];
      }

      return ["console"];
    },
  },
});

trace.track("App Opened", undefined, { to: ["backend"] });
```

- Without `defaults.to`, an event goes to every destination. A function receives the finished, frozen event and answers names. An empty list drops the event as `not-routed`, which is how you filter one out.
- An event's own `to` replaces `defaults.to`, and the function is not called for it.
- Routing fails closed. A function that throws or answers something other than a list drops the event as `not-routed` and sends it nowhere else. So does a `to` that is not a list, other than `null`, which counts as absent.
- A destination that consent closes is left out, and when the whole route is closed the event is `dropped: consent`. There is no failover: an event one destination failed is not sent to another.

## Add context in layers

Use it to attach the same values, such as the screen or the flow, to many events.

```ts
import { trace } from "src/trace";

trace.context({ screen: "cart", locale: null });

const checkout = trace.scope({ context: { flow: "checkout" } });

checkout.track(
  "Checkout Started",
  { cart: { id: "cart_1" }, value: 49.5, currency: "EUR" },
  { context: { screen: "payment" } },
);
```

- Layers combine key by key, later ones winning: `defaults.context`, then `trace.context()`, then the scope, then the call's `context`. A `null` removes a key.
- The constructor's layer and the `trace.context()` layer survive a change of user, because they describe the application.
- A scope is a `track` bound to one more layer. Its context is copied and sanitized when it is created. It holds no identity, does not nest and needs no closing.
- Context is sanitized when it is set, so a `trace.context()` value that cannot be sanitized changes nothing and records the diagnostic `context refused`. Most adapters put context into the event's properties, beneath them, so a property of the same name wins.
