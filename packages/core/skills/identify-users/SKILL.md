---
name: identify-users
description: "Use when telling Trace (@priemskiyyy/trace) who is tracking: trace.user on sign-in, trace.user(null) on sign-out, switching accounts, trace.traits, trace.group for workspaces, teams or companies, identity generations, what happens to events waiting when the user changes, resetting a stateful provider SDK after a reload with nobody signed in, and the identity-failed and identity step unsupported diagnostics. Not for consent (gate-consent) or per-request server identity (track-on-server)."
metadata:
  purpose: "Teach how Trace keeps each account's events and identity apart: the user, traits and groups are set once through Trace, which plans the provider's identify, reset, traits and group calls itself, so application code never calls a provider's identity methods directly."
  type: core
  library: "@priemskiyyy/trace"
  library_version: "0.1.0"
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

Read trace-runtime first. Identity is three calls on the Trace: `user`, `traits` and `group`. Trace remembers what each destination's provider last applied and, before every hand-off, sends that provider only the steps it needs to hold the event's identity. Application code never calls a provider's own identify or reset.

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

None of these calls returns anything or throws. A user `id` must be a string that is neither empty nor only white space; any other id is refused with the diagnostic `user refused`, and nothing changes. Call them where the session changes: in the sign-in and sign-out handlers, or in your auth library's own listener, subscribed once at the app entry. A component effect that watches a session value acts a render late, once per mounted copy, and on whatever the first render read: a session still loading as `null` signs the user out.

## Core Patterns

### Know what each call does to the identity generation

| Call                          | Current user | Result                                                                                                      |
| ----------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------- |
| `user({ id: "ada" })`         | none         | A new generation with `ada`. Traits and groups set while anonymous are kept: they described the same person |
| `user({ id: "ada", traits })` | `ada`        | The same generation; the traits merge                                                                       |
| `user({ id: "bob" })`         | `ada`        | A new generation with `bob`. Traits and groups are cleared, then `bob`'s traits set                         |
| `user(null)`                  | `ada`        | A new generation, anonymous, traits and groups cleared                                                      |
| `user(null)`                  | none         | Nothing, so a repeated sign-out never rotates anonymous ids                                                 |

Calling `user` with the current id again is therefore harmless: it only merges traits. Context set with `defaults.context` and `trace.context()` stays across generations, because it describes the application, not the account.

### Rely on Trace to keep accounts apart

An event is frozen when `track` returns, with the identity it was tracked under. When the user switches or signs out, every event of an earlier generation still waiting for a destination, in its buffer or behind an identity step, is dropped for it as `identity-changed`, so it is sent neither under the new user nor afterwards under the old one. A sign-in from anonymous drops nothing: an anonymous event waiting at the sign-in is still handed over anonymous, before the sign-in reaches that provider. An event already handed to a provider is not recalled.

Before each hand-off, Trace plans the steps for that provider from the identity methods its adapter has: `reset` when the provider may hold someone else, `identify` for a user it does not hold, `traits` with what changed and what was removed, and `group` for each membership that changed or was left. Each step is awaited, within `timeout`, before the next one and before the event. When nothing is waiting, Trace plans against the current identity, so a sign-in reaches a provider before its next event.

### Merge and remove traits

```ts
import { trace } from "src/trace";

trace.traits({ plan: "team", role: null });
```

`traits` merges into the current user, or into the anonymous visitor before a sign-in, and `null` removes a trait. With `schema.traits` (declare-events) they are typed and each value is validated; an invalid value or undeclared key costs only itself, recorded as `traits refused` with its path. Traits are sanitized when they are set, so a trait `redact` names never reaches a provider, and neither does its removal.

### Put the user in a group

```ts
import { trace } from "src/trace";

trace.group("workspace", {
  id: "workspace_1",
  traits: { plan: "team", seats: 12 },
});
trace.group("workspace", { id: "workspace_1", traits: { seats: 14 } });
trace.group("workspace", null);
```

Each group type holds one membership at a time. The same id merges its traits, another id replaces the membership with fresh traits, a trait set to `null` is removed, and `null` leaves the group. Memberships set while anonymous survive the sign-in; a switch or sign-out clears them. A type or id that is not a usable string is refused as `group refused`, as is a further type past `privacy.limits.breadth` (50). Every event carries the memberships held when it was tracked in `event.identity.groups`. Providers differ: Segment and RudderStack carry one configured group type and cannot leave a group, and Google Analytics, Firebase and Heap carry none; see each adapter's page.

### Reset a stateful SDK after a reload with nobody signed in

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

posthog-js, Amplitude, Mixpanel and analytics-next keep their user in their own storage, so after a reload they can still hold whoever was signed in last time. Trace starts each page load from what your application sets and never resets a provider at startup on its own: a plain page load, or a sign-in restored at startup, never resets. Reset the SDK yourself before `trace.start()` when nobody is signed in, so Trace applies consent after the reset (PostHog's reset returns consent to its configured default). A reset starts a new anonymous id, so reset only when a session ended, not for a visitor who never signed in. A sign-out or switch made before a destination opens resets that provider once, when it opens.

### Read identity failures

- A step that throws, rejects or outlasts `timeout` leaves the provider's identity unknown: Trace records `identity step failed`, skips the event that needed it as `identity-failed`, and starts the next plan with a reset where the provider has one. After a step and its retry both time out, Trace stops calling that provider's identity methods and skips every event that needs a step until one of those calls answers, so an SDK blocked from loading costs two calls rather than one per event.
- A step the provider cannot perform throws `TraceError` `UNSUPPORTED` from `identify`, `traits` or `group`: Trace records `identity step unsupported`, counts it as done, and the event still goes out.
- A destination without identity methods, such as HTTP, gets no steps; its adapter reads `event.identity` from each event.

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

Trace plans each provider's steps from what it last applied there, not by replaying your calls. A direct `identify` or `reset` changes the provider behind Trace's back, so a later plan can skip the reset or identify the provider needs, and events land under the wrong person. The startup reset above, made before `trace.start()`, is the one exception. Source: docs/users.md#what-each-provider-receives, docs/native-access.md#what-stops-applying.

### HIGH: A placeholder id for signed-out visitors

Wrong: `trace.user({ id: currentUser?.id ?? "anonymous" })`. Every signed-out visitor becomes one user in every provider, and PostHog refuses such ids outright. Correct: `trace.user(null)` when nobody is signed in, and `trace.user({ id })` only with a real account id. Source: docs/users.md, docs/adapters/posthog.md.

### HIGH: Account data in `trace.context()`

Wrong: `trace.context({ userEmail: user.email, plan: user.plan })`. Context survives a change of user, so the next account's events carry the previous account's values. Correct: account data goes into `trace.user({ id, traits })` or `trace.traits(...)`, which a switch or sign-out clears; context is for the application, screen or flow. Source: docs/context-and-scopes.md#the-layers.

### HIGH: Skipping the startup reset on a shared device

Without `posthogJs.reset()` (or the SDK's equivalent) before `trace.start()` when no session exists, a stateful SDK keeps the last signed-in user from its storage and files the next visitor's events under that person. Source: docs/users.md#after-a-reload.

### MEDIUM: Removing a redacted trait through Trace

`trace.traits({ email: null })` is withheld when `redact` names `email`, so the provider keeps whatever it already stored under that key. Clean such a key through the SDK, or never send it. Source: docs/privacy.md#redacting-by-key.

### MEDIUM: Expecting every provider to leave a group

Segment and RudderStack have no call to leave a group and report the leave as `identity step unsupported`; Amplitude's leave overwrites the membership as best effort; Google Analytics, Firebase and Heap have no `group` method, so they receive no group step at all. Trace never imitates a step. Source: docs/groups.md#what-each-provider-receives.

## Completion

- After a sign-in, the devtools header or `trace.diagnostics.get().identity` shows the user id and a new generation; after a sign-out, `null`.
- No application file calls a provider SDK's identify, alias or reset, apart from one reset before `trace.start()` when no session exists.
- `identity step failed` diagnostics are absent in normal use; `identity step unsupported` ones match what each provider's page says it cannot carry.
