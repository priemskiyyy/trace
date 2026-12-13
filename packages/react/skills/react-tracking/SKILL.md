---
name: react-tracking
description: "Use when tracking analytics events with Trace in React, Next.js or React Native (@priemskiyyy/trace-react): TraceProvider, the Register augmentation that types every hook, useTrace in event handlers, useTraceStatus, useDestinationStatus and useConsent instead of mirroring values into state, their onChange callback, a consent banner, server rendering and hydration reading idle and unknown, a client component for the provider in the App Router, screen views from the router, and flushing on AppState background. Not for creating, starting or configuring the Trace itself (trace-runtime)."
metadata:
  purpose: "Teach the React binding: the Trace is created, started and disposed outside React, the provider only publishes it, components track in handlers, and the hooks are the subscriptions, so no component copies status or consent into its own state."
  type: framework
  library: "@priemskiyyy/trace-react"
  library_version: "0.1.0"
  framework: react
sources:
  - src/index.ts
  - src/context/TraceProvider.tsx
  - src/hooks/useTrace.ts
  - src/hooks/useConsent.ts
  - src/hooks/useDestinationStatus.ts
  - src/hooks/internal/useObservableValue.ts
  - src/types/Register.ts
  - priemskiyyy/trace:docs/react.md
  - priemskiyyy/trace:docs/react-native.md
  - priemskiyyy/trace:docs/server-rendering.md
requires:
  - "@priemskiyyy/trace#trace-runtime"
  - "@priemskiyyy/trace#gate-consent"
---

# Trace in React

This skill builds on `@priemskiyyy/trace#trace-runtime` and `@priemskiyyy/trace#gate-consent`; read them first. `@priemskiyyy/trace-react` is a provider, `useTrace` and three hooks that observe the Trace's status, one destination's status and consent. It never starts, disposes or tracks anything: tracking is `trace.track`, called from handlers. It needs `react >=19.2 <20`, and works the same in React Native.

## Setup

```tsx
// src/trace.ts
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: { console: console() },
  consent: { console: ["analytics"] },
});

declare module "@priemskiyyy/trace-react" {
  interface Register {
    trace: typeof trace;
  }
}
```

```ts
// src/main.ts
import { trace } from "src/trace";

trace.start();
```

```tsx
// src/AnalyticsProvider.tsx
"use client";

import { TraceProvider } from "@priemskiyyy/trace-react";
import type { ReactNode } from "react";
import { trace } from "src/trace";

export const AnalyticsProvider = ({ children }: { children: ReactNode }) => (
  <TraceProvider trace={trace}>{children}</TraceProvider>
);
```

The `Register` augmentation types every hook with this Trace: its event names and properties, destination names and purposes. Without it, `TraceProvider` takes only an untyped Trace and refuses one that declares its events. Create the Trace in a module, never in a component, and start it from code that runs only in the browser: the entry of a client-rendered app, or `instrumentation-client.ts` in Next.js. A module that also runs during server rendering would start the browser Trace on the server (track-on-server covers server tracking). In the Next.js App Router, render the provider from a client component like this one, which imports the Trace module, because a Trace cannot pass from a server component as a prop; every entry of the package already carries `"use client"`.

## Core Patterns

### Track in handlers with `useTrace`

```tsx
import { useTrace } from "@priemskiyyy/trace-react";

export const CheckoutButton = ({
  cart,
}: {
  cart: { id: string; total: number };
}) => {
  const trace = useTrace();

  const handleCheckoutPress = () => {
    trace.track("Checkout Started", {
      cart: { id: cart.id },
      value: cart.total,
      currency: "EUR",
    });
  };

  return <button onClick={handleCheckoutPress}>Check out</button>;
};
```

`useTrace` returns the nearest provider's Trace, and throws `TraceError` `INVALID_CONFIGURATION` outside one. Its members are bound, so `trace.track` can be passed around. There is no hook that tracks on mount: a render can run more than once.

### Observe with the hooks instead of copying values

```tsx
import { useConsent, useTrace } from "@priemskiyyy/trace-react";

export const ConsentBanner = () => {
  const trace = useTrace();
  const consent = useConsent();

  const handleAcceptPress = () => {
    trace.consent.set({ analytics: "granted" });
    localStorage.setItem("consent.analytics", "granted");
  };

  const handleDeclinePress = () => {
    trace.consent.set({ analytics: "denied" });
    localStorage.setItem("consent.analytics", "denied");
  };

  if (consent.analytics !== "unknown") {
    return null;
  }

  return (
    <p>
      May we measure how the shop is used?
      <button onClick={handleAcceptPress}>Accept</button>
      <button onClick={handleDeclinePress}>Decline</button>
    </p>
  );
};
```

| Hook                         | Returns                                               | Server and hydrating render |
| ---------------------------- | ----------------------------------------------------- | --------------------------- |
| `useTraceStatus()`           | `{ state: "idle" \| "started" \| "disposed" }`        | `idle`                      |
| `useDestinationStatus(name)` | `idle`, `ready`, `failed` with `error`, or `disposed` | `idle`                      |
| `useConsent()`               | the decision for each purpose                         | `unknown` for every purpose |

Each hook subscribes through `useSyncExternalStore` and rerenders with each change. Rendering one opens no destination and tracks nothing. On the server and during the hydrating render, statuses read `idle` and every purpose `unknown`, even when the client already started the Trace or restored consent, so server and client markup match; the real value arrives right after hydration. A destination name the Trace was not built with is a type error, and throws `INVALID_CONFIGURATION` while rendering.

### React to changes with `onChange`

```tsx
import { useDestinationStatus } from "@priemskiyyy/trace-react";

export const BackendHealth = ({
  report,
}: {
  report: (error: unknown) => void;
}) => {
  const status = useDestinationStatus("console", (next) => {
    if (next.state === "failed") {
      report(next.error);
    }
  });

  return <span>{status.state}</span>;
};
```

Every hook takes an optional callback, told about every change after the render it follows, including one made before its listener attached. It runs on its own listener, so a callback that throws cannot disturb what React renders. Use it for side effects of a change, instead of a `useEffect` keyed on the hook's value.

### Track screen views from the router

```tsx
"use client";

import { useTrace } from "@priemskiyyy/trace-react";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

export const ScreenViews = () => {
  const trace = useTrace();
  const pathname = usePathname();

  useEffect(() => {
    trace.track("Screen Viewed", { path: pathname });
  }, [trace, pathname]);

  return null;
};
```

Trace has no navigation hook. Track from the router's own listener: an effect keyed on the path, as here with a `"Screen Viewed": event<{ path: string }>()` declaration, a React Router location listener, or a React Navigation `state` listener attached once where the navigation container is created. In development, Strict Mode runs a mount effect twice, so expect two events there.

### Flush when the app goes to the background

```ts
import { AppState } from "react-native";
import { trace } from "src/trace";

const subscription = AppState.addEventListener("change", (state) => {
  if (state === "background") {
    trace.flush({ timeout: 1_500 });
  }
});

export const stopFlushingOnBackground = () => {
  subscription.remove();
};
```

On the web, flush on `visibilitychange` to `hidden` instead (trace-runtime). React Native's PostHog, Firebase, Mixpanel and Segment SDKs have their own adapter packages; Amplitude, HTTP and the console use the same packages as the web.

## Common Mistakes

### HIGH: Creating or disposing the Trace inside React

Wrong:

```tsx
import { Trace } from "@priemskiyyy/trace";
import { console } from "@priemskiyyy/trace-console";
import { TraceProvider } from "@priemskiyyy/trace-react";
import { type ReactNode, useEffect, useState } from "react";
import { events } from "src/events";

export const AnalyticsProvider = ({ children }: { children: ReactNode }) => {
  const [trace] = useState(
    () => new Trace({ events, destinations: { console: console() } }),
  );

  useEffect(() => {
    trace.start();

    return () => trace.dispose();
  }, [trace]);

  return <TraceProvider trace={trace}>{children}</TraceProvider>;
};
```

Correct: create the Trace in `src/trace.ts` and start it from the client entry, as in Setup, and let the provider only publish it. Strict Mode runs the effect's cleanup once in development, and a disposed Trace never starts again, so tracking stops for the rest of the session; a remount or fast refresh builds a second Trace over the same SDKs. Source: docs/react.md#traceprovider.

### HIGH: Mirroring status or consent into state

Wrong: `const [consent, setConsent] = useState(trace.consent.get())` with a `useEffect` that subscribes and calls `setConsent`. It tears between the first render and the subscription, misses a change made in between, and breaks hydration. Correct: `const consent = useConsent()`, and the `onChange` callback for side effects. Source: src/hooks/internal/useObservableValue.ts.

### HIGH: Tracking while rendering

`trace.track(...)` in a component body runs on every render, twice per render in Strict Mode, and again on every rerender; on the server it waits in a buffer that never opens. Track in event handlers and router listeners. Source: docs/tracking.md#where-to-track.

### HIGH: No `Register` augmentation

Without `declare module "@priemskiyyy/trace-react" { interface Register { trace: typeof trace } }`, `TraceProvider` refuses the typed Trace and `useTrace().track` loses event names and properties. Declare it once, beside the Trace. Source: src/types/Register.ts.

### MEDIUM: Deciding on the first render's status

A component that redirects, hides a feature or reports an outage when `useDestinationStatus` reads `idle` or `useConsent` reads `unknown` misfires on every server render and hydration, where those are constants. Treat `idle` and `unknown` as "not known yet". Source: docs/server-rendering.md#bindings-on-the-server.

### MEDIUM: Passing the Trace from a server component

`<TraceProvider trace={trace}>` rendered from an App Router layout that is a server component fails, because a Trace is not serializable. Render the provider from a `"use client"` component that imports the Trace module. Source: docs/server-rendering.md#bindings-on-the-server.

## Completion

- One Trace is created in a module, registered through `Register`, and started from client-only code; the provider only publishes it.
- No component calls `new Trace` or `dispose`, tracks during render, or copies a status or consent into state.
- The consent banner reads `useConsent()` and writes with `trace.consent.set`.
