---
name: identify-users
description: "Use when identifying users with `@priemskiyyy/trace`: telling analytics who signed in or out, switching accounts, setting or removing user traits, putting the user in a workspace, team or company group, resetting a provider SDK that still holds the last user after a reload, and reading identity failure diagnostics. Not for consent (gate-consent) or identity per server request (track-on-server)."
metadata:
  purpose: "Teach how Trace keeps each account's events and identity apart: the user, traits and groups are set once through Trace, which plans the provider's identify, reset, traits and group calls itself, so application code never calls a provider's identity methods directly."
  type: core
  library: "@priemskiyyy/trace"
  library_version: "0.1.2"
sources:
  - src/utils/Trace.ts
  - src/utils/internal/identity/planIdentity.ts
  - priemskiyyy/trace:docs/users.md
  - priemskiyyy/trace:docs/groups.md
  - priemskiyyy/trace:docs/context-and-scopes.md
  - priemskiyyy/trace:docs/privacy.md
requires:
  - declare-events
  - trace-runtime
---

# Users, traits and groups

Read trace-runtime first. Identity is three calls on the Trace: `user`, `traits` and `group`. Trace remembers what each provider last applied, and before every hand-off it sends that provider only the identity steps it needs to hold the event's identity.

## Rules

- Set identity only through `trace.user`, `trace.traits` and `trace.group`. Never call the provider SDK's identify or reset (mistake "Calling the provider's identify or reset yourself").
- Call them in the sign-in and sign-out handlers, or in the auth library's own listener at the app entry. Never call them from a component effect that watches the session (Setup).
- Sign out with `trace.user(null)`, never with a shared fallback id (mistake "A shared fallback id for signed-out visitors").
- Put account data in traits, and keep `trace.context()` for the application (mistake "Account data in `trace.context()`").
- Reset a stateful SDK before `trace.start()` when a reload finds nobody signed in (pattern "Reset a stateful SDK after a reload with nobody signed in").
- Set `heldUser: "reset"` where another person can be signed in at the next launch (pattern "Reset an SDK that still holds somebody else").

## Setup

```ts
// src/session.ts
import { trace } from "src/trace";

type User = { id: string; plan: "free" | "pro"; workspaceId: string };

export const handleSignedIn = (user: User) => {
  trace.user({ id: user.id, traits: { plan: user.plan } });
  trace.group("workspace", { id: user.workspaceId });
};

export const handleSignedOut = () => {
  trace.user(null);
};
```

- None of these calls returns anything or throws.
- A user `id` must be a string that is neither empty nor only white space. Any other id is refused with the diagnostic `user refused`, and nothing changes.
- Call them where the session changes: in the sign-in and sign-out handlers, or in your auth library's own listener, subscribed once at the app entry.
- A component effect that watches a session value acts a render late, once per mounted copy, and on whatever the first render read. A session still loading as `null` signs the user out.

## Core Patterns

### Predict what each call does to the identity generation

Read this table to know whether a call starts a new identity generation, which decides what Trace keeps and what it drops.

```ts
import { trace } from "src/trace";

trace.user({ id: "ada" });
trace.user({ id: "ada", traits: { plan: "pro" } });
trace.user({ id: "bob" });
trace.user(null);
```

| Call                          | Current user | Result                                                                                                                       |
| ----------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `user({ id: "ada" })`         | none         | A new identity generation with `ada`. Traits and groups set while anonymous are kept, because they described the same person |
| `user({ id: "ada", traits })` | `ada`        | The same identity generation. The traits merge                                                                               |
| `user({ id: "bob" })`         | `ada`        | A new identity generation with `bob`. Traits and groups are cleared, then the traits of `bob` are set                        |
| `user(null)`                  | `ada`        | A new identity generation, anonymous, with traits and groups cleared                                                         |
| `user(null)`                  | none         | Nothing, so a repeated sign-out never rotates anonymous ids                                                                  |

- Calling `user` with the current id again is harmless: it only merges traits.
- Context set with `defaults.context` and `trace.context()` stays across identity generations, because it describes the application, not the account.

### Switch accounts without mixing their events

Call `trace.user` with the new account and let Trace keep each account's events apart.

```ts
import { trace } from "src/trace";

trace.user({ id: "ada" });
trace.track("Search Performed", { query: "invoices" });
trace.user({ id: "bob" });
trace.track("Search Performed", { query: "refunds" });
```

| Identity step | Trace plans it for a provider                |
| ------------- | -------------------------------------------- |
| `reset`       | when the provider may hold someone else      |
| `identify`    | for a user the provider does not hold        |
| `traits`      | with what changed and what was removed       |
| `group`       | for each membership that changed or was left |

- An event is frozen when `track` returns, with the identity it was tracked under. An event already handed to a provider is not recalled.
- A switch or sign-out drops, for each destination, every event of an earlier identity generation still waiting in its buffer or behind an identity step. The drop reason is `identity-changed`, and the event is sent neither under the new user nor afterwards under the old one.
- A sign-in from anonymous drops nothing. An anonymous event waiting at the sign-in is still handed over anonymous, before the sign-in reaches that provider.
- Trace plans the identity steps from the identity methods the adapter has. Each step is awaited, within `timeout`, before the next one and before the event. When nothing is waiting, Trace plans against the current identity, so a sign-in reaches a provider before its next event.

### Merge and remove traits

Use `trace.traits` when a trait of the signed-in user, or of the anonymous visitor, changes.

```ts
import { trace } from "src/trace";

trace.traits({ plan: "team", role: null });
```

- `traits` merges into the current user, or into the anonymous visitor before a sign-in. A `null` removes the trait.
- With `schema.traits` (declare-events), traits are typed and each value is validated. An invalid value or an undeclared key costs only itself, recorded as `traits refused` with its path.
- Traits are sanitized when they are set. A trait that `redact` names never reaches a provider, and neither does its removal.

### Put the user in a group

Use `trace.group` for a workspace, team or company the user belongs to. Each group type holds one membership at a time.

```ts
import { trace } from "src/trace";

trace.group("workspace", {
  id: "workspace_1",
  traits: { plan: "team", seats: 12 },
});
trace.group("workspace", { id: "workspace_1", traits: { seats: 14 } });
trace.group("workspace", null);
```

| Call for a group type | Result                                     |
| --------------------- | ------------------------------------------ |
| The same id           | Merges its traits                          |
| Another id            | Replaces the membership, with fresh traits |
| A trait set to `null` | Removes that trait                         |
| `null`                | Leaves the group                           |

- Memberships set while anonymous survive the sign-in. A switch or sign-out clears them.
- A type or id that is not a usable string is refused as `group refused`. So is a further type past `privacy.limits.breadth` (50).
- Every event carries the memberships held when it was tracked, in `event.identity.groups`.
- Providers differ. Segment and RudderStack carry one configured group type and cannot leave a group. Google Analytics, Firebase and Heap carry none. See each adapter's page.

### Reset a stateful SDK after a reload with nobody signed in

Use this with posthog-js, Amplitude, Mixpanel or analytics-next: they keep their user in their own storage, so after a reload they can still hold whoever was signed in last time.

```ts
import posthogJs from "posthog-js";
import { trace } from "src/trace";

export const startAnalytics = (session: { user: { id: string } } | null) => {
  if (session === null) {
    posthogJs.reset();
    trace.start();
    return;
  }

  trace.user(session.user);
  trace.start();
};
```

- Trace starts each page load from what your application sets. With nobody signed in it never resets a provider at startup, because it cannot tell an ended session from a visitor who never signed in.
- A browser SDK shares its user between all tabs, and each tab has its own Trace. Tell the others about a sign-in or sign-out, for example with a `BroadcastChannel` that calls `trace.user(...)`.
- Reset before `trace.start()`, so Trace applies consent after the reset. PostHog's reset returns consent to its configured default.
- A reset starts a new anonymous id. When your application can tell an ended session from a visitor who never signed in, reset only for the ended session.
- A sign-out or switch made before a destination opens resets that provider once, when it opens.

### Reset an SDK that still holds somebody else

Use this on shared devices, or wherever the account can change while the application is closed. Trace knows only the new user, and a provider that still holds the previous one can merge the two.

```ts
// src/trace.ts
import { Trace } from "@priemskiyyy/trace";
import { posthog } from "@priemskiyyy/trace-posthog";
import posthogJs from "posthog-js";
import { events } from "src/events";

export const trace = new Trace({
  events,
  destinations: { research: posthog({ sdk: posthogJs }) },
  heldUser: "reset",
});
```

- Before Trace identifies the first user, it asks each SDK whom it still holds, and resets that SDK when it is somebody else. The same user keeps the anonymous id.
- Amplitude, Ampli, PostHog, Mixpanel, Segment and RudderStack in the browser can say it, and so can Amplitude, PostHog and Segment on React Native.
- Mixpanel and Firebase on React Native cannot. Call the SDK's own reset before `trace.start()` when the application knows that the user changed.
- It does nothing while nobody is signed in. Keep the startup reset above for that.

### Read identity failures

Listen to the identity diagnostics while you check a provider's identity, or to forward identity failures to your own logging.

```ts
import { trace } from "src/trace";

export const stopWatchingIdentity = trace.diagnostics.events.subscribe(
  (diagnostic) => {
    if (diagnostic.source !== "identity") {
      return;
    }

    console.warn(diagnostic.type, diagnostic.destination, diagnostic.context);
  },
);
```

| What happened                                                              | Diagnostic                  | What Trace does                                                                                                                                                        |
| -------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An identity step throws, rejects or outlasts `timeout`                     | `identity step failed`      | Treats the provider's identity as unknown, skips the event that needed the step as `identity-failed`, and starts the next plan with a reset where the provider has one |
| The provider cannot perform the step and throws `TraceError` `UNSUPPORTED` | `identity step unsupported` | Counts the step as done, and the event still goes out                                                                                                                  |
| The destination has no identity methods, such as HTTP                      | none                        | Plans no identity steps. Its adapter reads `event.identity` from each event                                                                                            |

- The identity methods are `identify`, `traits` and `group`. Only an `UNSUPPORTED` error thrown by one of them marks a step unsupported.
- After an identity step and its retry both time out, Trace stops calling that provider's identity methods. It skips every event that needs a step until one of those calls answers, so an SDK blocked from loading costs two calls rather than one per event.

## Common Mistakes

### HIGH: Calling the provider's identify or reset yourself

Wrong:

```ts
import posthogJs from "posthog-js";
import { trace } from "src/trace";

export const handleSignedIn = (user: { id: string }) => {
  posthogJs.identify(user.id);
  trace.user(user);
};

export const handleSignedOut = () => {
  posthogJs.reset();
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleSignedIn = (user: { id: string }) => {
  trace.user(user);
};

export const handleSignedOut = () => {
  trace.user(null);
};
```

Trace plans each provider's identity steps from what it last applied there, not by replaying your calls. A direct identify or reset changes the provider behind Trace's back, so a later plan can skip the reset or identify the provider needs, and events land under the wrong person. The startup reset before `trace.start()` is the one exception. Source: docs/users.md#what-each-provider-receives, docs/native-access.md#what-stops-applying.

### HIGH: A shared fallback id for signed-out visitors

Wrong:

```ts
import { trace } from "src/trace";

export const handleSessionChanged = (currentUser: { id: string } | null) => {
  trace.user({ id: currentUser?.id ?? "anonymous" });
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleSessionChanged = (currentUser: { id: string } | null) => {
  if (currentUser === null) {
    trace.user(null);
    return;
  }

  trace.user({ id: currentUser.id });
};
```

A fallback id turns every signed-out visitor into one user in every provider, and PostHog refuses such ids outright. Call `trace.user({ id })` only with a real account id. Source: docs/users.md, docs/adapters/posthog.md.

### HIGH: Account data in `trace.context()`

Wrong:

```ts
import { trace } from "src/trace";

export const handleSignedIn = (user: { id: string; plan: string }) => {
  trace.user({ id: user.id });
  trace.context({ plan: user.plan });
};
```

Correct:

```ts
import { trace } from "src/trace";

export const handleSignedIn = (user: { id: string; plan: string }) => {
  trace.user({ id: user.id, traits: { plan: user.plan } });
};
```

Context survives a change of user, so the next account's events carry the previous account's values. Account data goes into `trace.user` traits or `trace.traits`, which a switch or sign-out clears, and context is for the application, screen or flow. Source: docs/context-and-scopes.md#the-layers.

### HIGH: Skipping the startup reset on a shared device

Wrong:

```ts
import { trace } from "src/trace";

export const startAnalytics = (session: { user: { id: string } } | null) => {
  if (session !== null) {
    trace.user(session.user);
  }

  trace.start();
};
```

Correct:

```ts
import posthogJs from "posthog-js";
import { trace } from "src/trace";

export const startAnalytics = (session: { user: { id: string } } | null) => {
  if (session === null) {
    posthogJs.reset();
    trace.start();
    return;
  }

  trace.user(session.user);
  trace.start();
};
```

Without `posthogJs.reset()`, or the SDK's equivalent, before `trace.start()` when no session exists, a stateful SDK keeps the last signed-in user from its storage. It files the next visitor's events under that person. Source: docs/users.md#after-a-reload.

### MEDIUM: Removing a redacted trait through Trace

`trace.traits({ email: null })` is withheld when `redact` names `email`, so the provider keeps whatever it already stored under that key. Clean such a key through the SDK, or never send it. Source: docs/privacy.md#redacting-by-key.

### MEDIUM: Expecting every provider to leave a group

Trace never imitates an identity step a provider lacks:

- Segment and RudderStack have no call to leave a group and report the leave as `identity step unsupported`.
- Amplitude's leave overwrites the membership, as a best effort.
- Google Analytics, Firebase and Heap have no `group` method, so they receive no group step at all.

Source: docs/groups.md#what-each-provider-receives.

## Completion

- After a sign-in, the devtools header or `trace.diagnostics.get().identity` shows the user id and a new identity generation. After a sign-out, the user is `null`. If not, find the handler or auth listener that should call `trace.user` and make sure it runs.
- `grep -rn "trace.user" src` finds no call inside a component effect. Move any you find to the sign-in or sign-out handler, or to the auth library's listener at the app entry.
- `grep -rnE "\.(identify|alias|reset)\(" src` finds no provider SDK call apart from one reset before `trace.start()` when no session exists. Replace any other with `trace.user`.
- `identity step failed` diagnostics are absent in normal use. If they appear, check that the SDK loads and answers within `timeout`. The step `heldUser` means the SDK could not say whom it holds, so Trace identified the new user without a reset.
- Every `identity step unsupported` diagnostic matches what the provider's adapter page says it cannot carry. If one does not, compare the call with that page.
