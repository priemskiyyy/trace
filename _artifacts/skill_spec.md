# Trace — Skill Spec

Trace declares analytics events once in a typed registry, tracks them through one runtime that keeps identity, consent and delivery evidence per destination, and hands each event to providers through adapters, with bindings for React, Vue, Solid and Svelte. The skills teach agents to observe the runtime through subscriptions instead of copied values, to keep one Trace per application (and one per request on a server), to leave identity and consent to Trace instead of calling provider SDKs, and to read receipts instead of guessing what was delivered.

## Domains

| Domain                 | Description                                                                                                      | Skills                                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Declaring events       | The events registry, Standard Schema validation, and the types derived from it.                                  | declare-events                                                                            |
| Running a Trace        | The runtime lifecycle, tracking, receipts, subscriptions, routing, context, flushing and per-request server use. | trace-runtime, track-on-server                                                            |
| Users and consent      | Identity generations, traits, groups and the consent gates in front of destinations.                             | identify-users, gate-consent                                                              |
| Tracking in components | The React, Vue, Solid and Svelte bindings over one Trace.                                                        | react-tracking, vue-tracking, solid-tracking, svelte-tracking                             |
| Sending to providers   | Adapters that map an event onto a provider SDK or a backend, existing or new.                                    | write-adapter, http-adapter, posthog-adapter, amplitude-adapter, google-analytics-adapter |
| Testing tracking       | Tests for code that tracks, over the mock adapter.                                                               | test-tracking                                                                             |
| Inspecting a Trace     | Seeing destinations, receipts and diagnostics during development.                                                | trace-devtools                                                                            |
| Adopting Trace         | Moving an application from direct provider SDK calls to Trace.                                                   | migrate-to-trace                                                                          |

## Skill Inventory

| Skill                    | Type      | Domain               | Package                            | Failure modes |
| ------------------------ | --------- | -------------------- | ---------------------------------- | ------------- |
| declare-events           | core      | event-definitions    | packages/core                      | 6             |
| trace-runtime            | core      | runtime              | packages/core                      | 9             |
| identify-users           | core      | identity-and-consent | packages/core                      | 6             |
| gate-consent             | core      | identity-and-consent | packages/core                      | 6             |
| track-on-server          | core      | runtime              | packages/core                      | 6             |
| test-tracking            | core      | testing              | packages/core                      | 5             |
| write-adapter            | core      | destinations         | packages/core                      | 7             |
| migrate-to-trace         | lifecycle | adoption             | packages/core                      | 6             |
| react-tracking           | framework | framework-bindings   | packages/react                     | 6             |
| vue-tracking             | framework | framework-bindings   | packages/vue                       | 6             |
| solid-tracking           | framework | framework-bindings   | packages/solid                     | 5             |
| svelte-tracking          | framework | framework-bindings   | packages/svelte                    | 5             |
| http-adapter             | core      | destinations         | packages/adapters/http             | 5             |
| posthog-adapter          | core      | destinations         | packages/adapters/posthog          | 6             |
| amplitude-adapter        | core      | destinations         | packages/adapters/amplitude        | 6             |
| google-analytics-adapter | core      | destinations         | packages/adapters/google-analytics | 6             |
| trace-devtools           | core      | tooling              | packages/devtools                  | 5             |

## Failure Mode Inventory

### declare-events (6 failure modes)

| #   | Mistake                                         | Priority | Source                                          |
| --- | ----------------------------------------------- | -------- | ----------------------------------------------- |
| 1   | A schema that validates asynchronously          | HIGH     | src/utils/internal/schema/validateWithSchema.ts |
| 2   | Building event names at runtime or casting them | HIGH     | docs/events.md#names-trace-does-not-know        |
| 3   | One object schema for `schema.traits`           | HIGH     | src/types/TraceSchema.ts                        |
| 4   | Dates, maps and class instances in properties   | HIGH     | docs/privacy.md#values-that-are-not-plain-data  |
| 5   | A type argument for data from outside           | MEDIUM   | docs/events.md#three-ways-to-declare-an-event   |
| 6   | Renaming events per provider in code            | MEDIUM   | docs/events.md#names                            |

### trace-runtime (9 failure modes)

| #   | Mistake                                              | Priority | Source                                              |
| --- | ---------------------------------------------------- | -------- | --------------------------------------------------- |
| 1   | Polling or copying a value instead of subscribing    | HIGH     | src/types/ObservableValue.ts, docs/native-access.md |
| 2   | Expecting `subscribe` to pass the value or replay it | HIGH     | src/types/ObservableValue.ts                        |
| 3   | Awaiting `settled` before the user can move on       | HIGH     | docs/tracking.md, docs/receipts.md                  |
| 4   | A Trace per component, render or call                | HIGH     | docs/mental-model.md                                |
| 5   | Two destinations over one SDK instance               | HIGH     | docs/troubleshooting.md#an-event-arrives-twice      |
| 6   | Tracking from inside a listener                      | HIGH     | docs/tracking.md#where-to-track                     |
| 7   | Retrying an `indeterminate` outcome                  | MEDIUM   | docs/receipts.md#outcomes-per-destination           |
| 8   | Disposing on sign-out or unmount                     | MEDIUM   | docs/flush.md#dispose                               |
| 9   | Reading `ready` as delivery                          | MEDIUM   | docs/flush.md#start                                 |

### identify-users (6 failure modes)

| #   | Mistake                                           | Priority | Source                                                                               |
| --- | ------------------------------------------------- | -------- | ------------------------------------------------------------------------------------ |
| 1   | Calling the provider's identify or reset yourself | HIGH     | docs/users.md#what-each-provider-receives, docs/native-access.md#what-stops-applying |
| 2   | A placeholder id for signed-out visitors          | HIGH     | docs/users.md, docs/adapters/posthog.md                                              |
| 3   | Account data in `trace.context()`                 | HIGH     | docs/context-and-scopes.md#the-layers                                                |
| 4   | Skipping the startup reset on a shared device     | HIGH     | docs/users.md#after-a-reload                                                         |
| 5   | Removing a redacted trait through Trace           | MEDIUM   | docs/privacy.md#redacting-by-key                                                     |
| 6   | Expecting every provider to leave a group         | MEDIUM   | docs/groups.md#what-each-provider-receives                                           |

### gate-consent (6 failure modes)

| #   | Mistake                                                     | Priority | Source                                       |
| --- | ----------------------------------------------------------- | -------- | -------------------------------------------- |
| 1   | A gated SDK initialized opted in                            | CRITICAL | docs/consent.md#the-providers-own-collection |
| 2   | Not restoring the stored decision before `start`            | HIGH     | docs/consent.md#decisions                    |
| 3   | Expecting events from before the grant to arrive            | HIGH     | docs/consent.md#what-a-gate-does             |
| 4   | Switching the SDK's opt-in yourself for a gated destination | HIGH     | docs/consent.md#the-providers-own-collection |
| 5   | Treating `unknown` as allowed                               | MEDIUM   | docs/consent.md#what-a-gate-does             |
| 6   | Copying decisions into a variable                           | MEDIUM   | src/types/TraceConsent.ts                    |

### track-on-server (6 failure modes)

| #   | Mistake                                         | Priority | Source                                                    |
| --- | ----------------------------------------------- | -------- | --------------------------------------------------------- |
| 1   | One Trace shared by every request               | CRITICAL | docs/servers.md, docs/context-and-scopes.md#scopes        |
| 2   | Returning before `flush`                        | HIGH     | docs/server-rendering.md#flush-before-the-runtime-freezes |
| 3   | No `anonymousId` for signed-out traffic         | HIGH     | docs/servers.md#the-four-server-adapters                  |
| 4   | Closing the shared client per request           | HIGH     | docs/servers.md#shutting-the-client-down                  |
| 5   | Flushing every request on a concurrent server   | MEDIUM   | docs/servers.md#flushing-and-concurrency                  |
| 6   | Tracking during a render with the browser Trace | MEDIUM   | docs/server-rendering.md#whether-to-start-on-the-server   |

### test-tracking (5 failure modes)

| #   | Mistake                                         | Priority | Source                                |
| --- | ----------------------------------------------- | -------- | ------------------------------------- |
| 1   | Mocking `track` or the provider SDK             | HIGH     | docs/testing.md                       |
| 2   | Asserting on the masked value of a redacted key | HIGH     | docs/privacy.md#redacting-by-key      |
| 3   | Asserting before the receipt settles            | HIGH     | src/mock/createMockAdapter.ts         |
| 4   | Expecting a session before `start`              | MEDIUM   | docs/flush.md#start                   |
| 5   | One Trace for the whole test file               | MEDIUM   | docs/testing.md#dispose-between-tests |

### write-adapter (7 failure modes)

| #   | Mistake                                          | Priority | Source                               |
| --- | ------------------------------------------------ | -------- | ------------------------------------ |
| 1   | Throwing from `track` instead of answering       | HIGH     | docs/writing-an-adapter.md#the-rules |
| 2   | A `reset` that throws `UNSUPPORTED`              | HIGH     | src/types/AnalyticsSession.ts        |
| 3   | Importing or initializing the SDK in the adapter | HIGH     | docs/writing-an-adapter.md#the-rules |
| 4   | Claiming evidence the SDK does not prove         | HIGH     | src/types/TrackEvidence.ts           |
| 5   | Session identity on a per-call provider          | MEDIUM   | docs/writing-an-adapter.md#the-rules |
| 6   | Reading `Date.now()` in the adapter              | MEDIUM   | src/types/TrackContext.ts            |
| 7   | Registering event data as provider globals       | MEDIUM   | docs/writing-an-adapter.md#the-rules |

### migrate-to-trace (6 failure modes)

| #   | Mistake                                             | Priority | Source                                               |
| --- | --------------------------------------------------- | -------- | ---------------------------------------------------- |
| 1   | Tracking an event both ways                         | CRITICAL | docs/recipes.md#migrating-from-direct-provider-calls |
| 2   | Leaving the SDK's identify and reset calls in place | HIGH     | docs/users.md#what-each-provider-receives            |
| 3   | Renaming events and properties during the migration | HIGH     | docs/events.md#names                                 |
| 4   | Leaving the banner's opt-in calls                   | HIGH     | docs/consent.md#the-providers-own-collection         |
| 5   | Keeping account data in super properties            | MEDIUM   | docs/native-access.md#what-stops-applying            |
| 6   | Expecting Trace to capture page views or clicks     | MEDIUM   | docs/recipes.md#screen-views                         |

### react-tracking (6 failure modes)

| #   | Mistake                                      | Priority | Source                                          |
| --- | -------------------------------------------- | -------- | ----------------------------------------------- |
| 1   | Creating or disposing the Trace inside React | HIGH     | docs/react.md#traceprovider                     |
| 2   | Mirroring status or consent into state       | HIGH     | src/hooks/internal/useObservableValue.ts        |
| 3   | Tracking while rendering                     | HIGH     | docs/tracking.md#where-to-track                 |
| 4   | No `Register` augmentation                   | HIGH     | src/types/Register.ts                           |
| 5   | Deciding on the first render's status        | MEDIUM   | docs/server-rendering.md#bindings-on-the-server |
| 6   | Passing the Trace from a server component    | MEDIUM   | docs/server-rendering.md#bindings-on-the-server |

### vue-tracking (6 failure modes)

| #   | Mistake                                        | Priority | Source                                         |
| --- | ---------------------------------------------- | -------- | ---------------------------------------------- |
| 1   | Calling `track` on the ref                     | HIGH     | src/composables/useTrace.ts                    |
| 2   | Copying a value out of the ref in `setup`      | HIGH     | src/composables/internal/useObservableValue.ts |
| 3   | Creating or disposing the Trace in a component | HIGH     | docs/vue.md#traceprovider                      |
| 4   | No `Register` augmentation                     | HIGH     | src/types/Register.ts                          |
| 5   | Passing a prop value instead of a getter       | MEDIUM   | src/composables/useDestinationStatus.ts        |
| 6   | Tracking in `setup` or a render function       | MEDIUM   | docs/tracking.md#where-to-track                |

### solid-tracking (5 failure modes)

| #   | Mistake                                        | Priority | Source                                 |
| --- | ---------------------------------------------- | -------- | -------------------------------------- |
| 1   | Reading an accessor once in the component body | HIGH     | src/primitives/useConsent.ts           |
| 2   | Calling `track` on the accessor                | HIGH     | src/primitives/useTrace.ts             |
| 3   | Creating or disposing the Trace in a component | HIGH     | docs/solid.md#traceprovider            |
| 4   | No `Register` augmentation                     | HIGH     | src/types/Register.ts                  |
| 5   | Passing `props.name` instead of an accessor    | MEDIUM   | src/primitives/useDestinationStatus.ts |

### svelte-tracking (5 failure modes)

| #   | Mistake                                        | Priority | Source                                |
| --- | ---------------------------------------------- | -------- | ------------------------------------- |
| 1   | Destructuring `current`                        | HIGH     | src/types/ReadableValue.ts            |
| 2   | Calling `track` on the readable value          | HIGH     | src/utilities/useTrace.ts             |
| 3   | Creating or disposing the Trace in a component | HIGH     | docs/svelte.md#traceprovider          |
| 4   | No `Register` augmentation                     | HIGH     | src/types/Register.ts                 |
| 5   | Passing `props.name` instead of a getter       | MEDIUM   | src/utilities/useDestinationStatus.ts |

### http-adapter (5 failure modes)

| #   | Mistake                                      | Priority | Source                                    |
| --- | -------------------------------------------- | -------- | ----------------------------------------- |
| 1   | Resolving when the backend refused the event | CRITICAL | docs/http-backend.md#what-request-must-do |
| 2   | Not awaiting the request                     | HIGH     | src/http.ts                               |
| 3   | Dropping `signal`                            | HIGH     | docs/http-backend.md#what-request-must-do |
| 4   | No idempotency key                           | HIGH     | docs/http-backend.md#what-request-must-do |
| 5   | Retrying until past the timeout              | MEDIUM   | docs/http-backend.md#what-it-does-not-do  |

### posthog-adapter (6 failure modes)

| #   | Mistake                                                   | Priority | Source                                         |
| --- | --------------------------------------------------------- | -------- | ---------------------------------------------- |
| 1   | posthog-js initialized opted in under a consent gate      | CRITICAL | README.md#consent                              |
| 2   | Calling `posthog.identify`, `reset` or `capture` directly | HIGH     | priemskiyyy/trace:docs/users.md#after-a-reload |
| 3   | Sending `$`-prefixed properties through Trace             | HIGH     | README.md#how-an-event-is-mapped               |
| 4   | Two destinations over one instance                        | HIGH     | README.md#behavior                             |
| 5   | Turning on cookieless mode                                | MEDIUM   | README.md#consent                              |
| 6   | Expecting `trace.flush()` to send PostHog's batch         | MEDIUM   | README.md#behavior                             |

### amplitude-adapter (6 failure modes)

| #   | Mistake                                                   | Priority | Source                                         |
| --- | --------------------------------------------------------- | -------- | ---------------------------------------------- |
| 1   | A plugin that was never added to the SDK                  | CRITICAL | README.md#create-a-trace                       |
| 2   | Calling `init` again or `remove(plugin)` while Trace runs | HIGH     | README.md#create-a-trace                       |
| 3   | Not awaiting `init`                                       | HIGH     | README.md#behavior                             |
| 4   | Initializing opted in under a consent gate                | HIGH     | README.md#consent                              |
| 5   | The browser `init` signature on React Native              | MEDIUM   | README.md#create-a-trace                       |
| 6   | Calling `setUserId`, `reset` or `identify` on the SDK     | MEDIUM   | priemskiyyy/trace:docs/users.md#after-a-reload |

### google-analytics-adapter (6 failure modes)

| #   | Mistake                               | Priority | Source                           |
| --- | ------------------------------------- | -------- | -------------------------------- |
| 1   | A plain `config` after a user was set | CRITICAL | README.md#behavior               |
| 2   | The opt-out switch set too late       | HIGH     | README.md#consent                |
| 3   | Answers without `satisfies Ga4Event`  | HIGH     | README.md#options                |
| 4   | Nested context or parameters          | HIGH     | README.md#how-an-event-is-mapped |
| 5   | Page views counted twice              | MEDIUM   | README.md#behavior               |
| 6   | This adapter on a Firebase page       | MEDIUM   | README.md#behavior               |

### trace-devtools (5 failure modes)

| #   | Mistake                                                       | Priority | Source                   |
| --- | ------------------------------------------------------------- | -------- | ------------------------ |
| 1   | Shipping the inspector to production                          | HIGH     | docs/devtools.md         |
| 2   | A wrapper outside the provider                                | HIGH     | src/react.tsx            |
| 3   | Reading `[Redacted]` as what destinations received            | HIGH     | docs/devtools.md#privacy |
| 4   | Calling `createDevtools()` inside the attachment or a handler | MEDIUM   | src/svelte.ts            |
| 5   | Mounting the class twice                                      | MEDIUM   | src/TraceDevtools.ts     |

## Tensions

| Tension                                                | Skills                                                                                         | Agent implication                                                                                                                                                                             |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One Trace per application, one per request             | trace-runtime ↔ track-on-server ↔ react-tracking                                               | An agent that carries the browser setup into server code shares one identity across requests; one that carries the server habit into the browser disposes a Trace that can never start again. |
| No direct SDK identity calls, except the startup reset | identify-users ↔ migrate-to-trace ↔ posthog-adapter ↔ amplitude-adapter                        | Removing every reset leaks the previous user on shared devices; keeping the sign-out reset beside trace.user(null) desynchronizes Trace's identity plan.                                      |
| Consent is a gate, not a buffer                        | gate-consent ↔ react-tracking ↔ vue-tracking ↔ solid-tracking ↔ svelte-tracking                | An agent that tracks an onboarding event before the banner is answered, or decides from the first render's consent, loses the event or misreads a returning visitor as undecided.             |
| Who initializes the SDK                                | trace-runtime ↔ posthog-adapter ↔ amplitude-adapter ↔ google-analytics-adapter ↔ write-adapter | An agent that moves init into an adapter makes it warm, and one that initializes late without calling trace.start() again lets the waiting events expire.                                     |

## Cross-References

| From             | To                       | Reason                                                                                                        |
| ---------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| declare-events   | google-analytics-adapter | GA4 is the one destination that renames events, through a ga4() map typed by the registry.                    |
| trace-runtime    | trace-devtools           | Statuses, receipts and diagnostics from the runtime are what the inspector shows.                             |
| identify-users   | track-on-server          | Server identity is per request, with anonymousId for signed-out traffic, instead of generations on one Trace. |
| gate-consent     | posthog-adapter          | Each adapter documents its own opted-out initialization and collection switch.                                |
| write-adapter    | test-tracking            | A new adapter is verified with the conformance suite, and application tests use the mock adapter.             |
| migrate-to-trace | identify-users           | Replacing direct identify and reset calls is where a migration most often goes wrong.                         |
| test-tracking    | trace-devtools           | Diagnostics read in tests are the same stream the inspector records.                                          |

## Subsystems & Reference Candidates

| Skill             | Subsystems                                                | Reference candidates                           |
| ----------------- | --------------------------------------------------------- | ---------------------------------------------- |
| trace-runtime     | receipts, routing, context, flush                         | receipts and outcomes (references/receipts.md) |
| track-on-server   | posthog-node, amplitude-node, segment-node, mixpanel-node | —                                              |
| react-tracking    | React Native (same package)                               | —                                              |
| amplitude-adapter | browser SDK, React Native SDK                             | —                                              |

## Remaining Gaps

| Skill                         | Question                                                        | Status |
| ----------------------------- | --------------------------------------------------------------- | ------ |
| ampli-adapter                 | Write the ampli adapter skill.                                  | open   |
| amplitude-node-adapter        | Write the amplitude-node adapter skill.                         | open   |
| posthog-node-adapter          | Write the posthog-node adapter skill.                           | open   |
| posthog-react-native-adapter  | Write the posthog-react-native adapter skill.                   | open   |
| mixpanel-adapter              | Write the mixpanel adapter skill.                               | open   |
| mixpanel-node-adapter         | Write the mixpanel-node adapter skill.                          | open   |
| mixpanel-react-native-adapter | Write the mixpanel-react-native adapter skill.                  | open   |
| segment-adapter               | Write the segment adapter skill.                                | open   |
| segment-node-adapter          | Write the segment-node adapter skill.                           | open   |
| segment-react-native-adapter  | Write the segment-react-native adapter skill.                   | open   |
| rudderstack-adapter           | Write the rudderstack adapter skill.                            | open   |
| firebase-adapter              | Write the firebase adapter skill.                               | open   |
| firebase-react-native-adapter | Write the firebase-react-native adapter skill.                  | open   |
| heap-adapter                  | Write the heap adapter skill.                                   | open   |
| plausible-adapter             | Write the plausible adapter skill.                              | open   |
| umami-adapter                 | Write the umami adapter skill.                                  | open   |
| fathom-adapter                | Write the fathom adapter skill.                                 | open   |
| vercel-adapter                | Write the vercel adapter skill.                                 | open   |
| console-adapter               | Write the console adapter skill.                                | open   |
| vue-tracking                  | Check Vue and Svelte single-file component examples by machine. | open   |

## Recommended Skill File Structure

- **Core skills:** declare-events, trace-runtime, identify-users, gate-consent, track-on-server, test-tracking, write-adapter, http-adapter, posthog-adapter, amplitude-adapter, google-analytics-adapter, trace-devtools
- **Framework skills:** react-tracking, vue-tracking, solid-tracking, svelte-tracking
- **Lifecycle skills:** migrate-to-trace
- **Reference files:** trace-runtime (receipts and outcomes)

## Composition Opportunities

| Library               | Integration points                           | Composition skill needed?        |
| --------------------- | -------------------------------------------- | -------------------------------- |
| Zod, Valibot, ArkType | Standard Schema event and trait declarations | no — covered by declare-events   |
| TanStack Devtools     | traceDevtoolsPlugin in a TanStack pane       | no — covered by trace-devtools   |
| Ampli                 | fromAmpli and the Ampli destination          | yes — ampli-adapter (planned)    |
| Flare                 | the Flare bridge over trace.events           | no — documented in docs/flare.md |

## Coverage and batch history

### Batch 1 — 2026-12-13, all packages 0.1.0, source revision e8c9fa7

- **Scope:** 17 skills across core (8), the four bindings, the HTTP, PostHog, Amplitude and Google Analytics adapters, and devtools. The console adapter is taught inside the setup examples, and the four server adapters inside track-on-server. The other 19 adapter packages are planned entries in skill_tree.yaml.
- **Sources:** every claim was read against the package sources and docs listed in each skill. Behaviour the skills lean on was confirmed in source: the lane's buffer expiry (`buffer-expired` versus `skipped: start-failed`), the schema validator's asynchronous and throwing refusals, the empty-name check in `readOptions`, the bindings subscribing in `onMount`/`onMounted` behind constant server snapshots, the Solid devtools wrapper returning nothing on the server, and the diagnostic phrases in `DIAGNOSTIC_TYPES`.
- **Decisions:**
  - Skills are organized around where agents misuse Trace: subscriptions instead of polled or copied values (trace-runtime and every binding), lifecycle ownership (one Trace per application, one per request on a server, never created or disposed by a component), typed contracts (the registry, `Register`, `ga4()` with `satisfies`), and each adapter's own initialization, consent and identity rules.
  - Prerequisites in another package use the consumer form `@priemskiyyy/trace#<skill>`, because `requires` resolves bare names within the owning package only.
  - Examples import application modules as `src/...`, as the repository's own code does, and share one `src/events.ts` registry so names and properties stay checked across skills.
  - The framework skills start the Trace from client-only code (a client entry, Next.js `instrumentation-client.ts`, a Nuxt `.client` plugin, SolidStart `entry-client.tsx`, SvelteKit `hooks.client.ts`) instead of at module scope, so a module imported during server rendering never starts the browser Trace.
  - The migration skill keeps the provider's existing event names and property keys, because renaming during a migration empties existing charts.
  - Solid examples carry `/** @jsxImportSource solid-js */`; the skill says a Solid project sets this in tsconfig instead. Examples that use `import.meta.env`, `import.meta.hot` or `window.gtag` carry a `vite/client` or `gtag.js` type reference, so they compile on their own.
  - No example is marked `no-check`: every wrong pattern is either valid code that misbehaves at runtime, and is checked, or described in prose.
  - Receipt states, outcome reasons, evidence and losses live in trace-runtime's `references/receipts.md`, because they are dense and only needed when branching on them.
- **Checks:**
  - `intent maintainer validate`: 17 skill files pass.
  - Every ts and tsx fence (92: 77 ts, 15 tsx) also compiled under strict options (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`) against the workspace sources with the four bindings registered; 0 diagnostics. Mutations (a misspelled property key, a misspelled consent purpose in a Solid tsx fence, a broken import between examples) were reported. The 10 other fences (6 svelte, 2 vue, 1 html, 1 js) were reviewed by hand.
  - The test-tracking and write-adapter examples ran under vitest: 5 tests, and the conformance suite over the example adapter (7 passed, 2 skipped for its absent `group` and `flush`). Separate vitest probes confirmed the claims the skills make about undeclared names, asynchronous schemas, `Date` and `Map` values, `z.coerce.date()` output, `not-routed`, HTTP failures and `flush` answering `unsupported`, `context` removal with `null`, `destination()` for an unknown name, subscribing after `dispose`, and an invalid consent decision becoming `denied`.
  - An independent review of every claim against the sources reported 12 findings; 10 were confirmed and corrected: receipt time is bounded per provider call rather than by one `timeout`, `DELIVERY_FAILED` also covers ids an adapter refuses, a trait's loss clears on a later loss-free update, destinations without `group` get no group step, `email` is not a default sensitive key, React hooks read current values outside hydration, a held mock track is recorded at once, super properties bypass Trace and are cleared only by the SDK's own reset, a `$set` property is omitted while its PostHog event is still sent, and the devtools timeline and masking prove nothing about delivery. docs/troubleshooting.md, docs/receipts.md, docs/groups.md and docs/native-access.md were corrected with them. Two were rejected: a function passed as a per-event `to` is evaluated at runtime, but `to` is typed as a list, so no typed call reaches that path; and docs/server-rendering.md's mount rule is stated for server-rendered pages, where it holds for React too. Separately, docs/testing.md asserted a masked `[Redacted]` value that a vitest run disproved (the key is removed), docs/server-rendering.md said every devtools wrapper renders a host element on the server (Solid renders nothing, a Svelte attachment never runs), and docs/api.md marked the `subscribe` listener optional; all three were corrected.
- **Remaining work:** the planned adapter skills (Ampli, the server and React Native adapters, Mixpanel, Segment, RudderStack, Firebase, Heap, Plausible, Umami, Fathom, Vercel, console); machine checks for Vue and Svelte single-file component examples.
