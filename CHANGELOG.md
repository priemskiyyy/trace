# Changelog

## @priemskiyyy/trace 0.1.4 - 2026-12-31

- An event arrives when its text was cut in the middle of an emoji. Trace shortens a text after 2000 characters, and half of an emoji could be left at its end. Plausible's server refused the whole event for that. Half of an emoji becomes `�` now, in every text and key. When your application left it behind, the text is a `coerced` loss.

## @priemskiyyy/trace-plausible 0.1.3 - 2026-12-30

- An event with a long text in Cyrillic, Chinese or emoji arrives. Plausible's documentation gives its limits in characters, but its server counts bytes and refuses the whole event over them, so a Ukrainian comment of more than 1000 letters lost its event. Values are cut to 2000 bytes now, always between two characters, and a name over 300 bytes is left out.

## @priemskiyyy/trace-posthog-node 0.1.3 - 2026-12-30

- It takes version 6 of `posthog-node` too. The `flush()` of that version never rejects, so `trace.flush()` would have answered `flushed` for events that never arrived. It answers `failed` with the client's own error for events that are lost, those that PostHog dropped from a batch it took included, and `failed` with `DELIVERY_FAILED` while the network keeps events in the queue.
- A flush asks the client a moment after the call, once the client has told what it queued.

## @priemskiyyy/trace-posthog-react-native 0.1.3 - 2026-12-30

- It takes version 5 of `posthog-react-native` too. The `flush()` of that version never rejects either. `trace.flush()` answers `failed` with `DELIVERY_FAILED` when an event that was queued was lost, was dropped by PostHog from a batch it took, or is still in the queue, as it is for a while after a dead network.

## @priemskiyyy/trace-firebase 0.1.3 - 2026-12-30

- It takes version 13 of `firebase` too. With version 12 nothing changes.

## @priemskiyyy/trace-firebase-react-native 0.1.3 - 2026-12-30

- It takes version 27 of `@react-native-firebase/analytics` too. That one asks for more of the application: Android from API 24, Kotlin 2.4.0 or newer, and Firebase from the Swift Package Manager on iOS. With version 26 nothing changes.

## @priemskiyyy/trace-mixpanel-react-native 0.1.3 - 2026-12-30

- It takes version 4 of `mixpanel-react-native` too, which needs iOS 15 or newer. With version 3 nothing changes.

## @priemskiyyy/trace 0.1.3 - 2026-12-30

- New option `createId`, which makes the id of each event: `receipt.id`, and the one that every destination gets. `ids.event.create` of [Mint](https://github.com/priemskiyyy/mint) fits as it is, where `event` is a `uuid()`. It has to be a UUID, because PostHog and Mixpanel take no other id. For anything else, and for a `createId` that throws, the event goes out with a UUID of Trace's as before and an `invalid` loss at `id`. See [an id of your own](docs/receipts.md#an-id-of-your-own).
- An async `now`, `privacy.redact` or `defaults.to` that rejects no longer ends a Node process, and neither does an async `createId`. All four have to answer at once, so nobody waits for the promise.

## @priemskiyyy/trace-devtools 0.1.3 - 2026-12-30

- The timeline shows the end of an event id and no longer its beginning, because ids that sort by time all begin alike.

## @priemskiyyy/trace-fathom 0.1.3 - 2026-12-30

- An async `value` that rejects no longer ends a Node process. It has to answer at once, so the event goes out without a value and with an `invalid` loss at `value`, as before.

## @priemskiyyy/trace 0.1.2 - 2026-12-29

- New option `heldUser`, `"keep"` by default. With `"reset"`, before the first user is identified, Trace asks each destination's SDK whom it still holds from an earlier page load or launch, and resets that SDK first when it is somebody else. The same user, nobody, and every Trace without the option get the steps they always got. With nobody signed in nothing is reset. See [users](docs/users.md#when-somebody-else-is-signed-in).
- An adapter's session may have `heldUser()`, which answers the id of the user its SDK holds, or `null`. Adapters without it stay valid, and `testAnalyticsAdapter` checks it where it is present.
- `flush()` called by a listener of `trace.events` or of the `event accepted` diagnostic waits for the event that the listener was told of. It answered `drained: true` while that event was still on its way.
- `flush()` called by a listener that hears an event of the previous user dropped waits until the next user is identified.
- A diagnostics or status listener that calls `start()` at every failure no longer loops when several destinations fail.
- A user or a trait that a listener sets while an event is accepted is what the provider holds afterwards. The provider was signed out again until the next event.
- A `flush()` does not wait for the identity steps of what was tracked after it.
- A property given as `undefined` takes no room from the real ones, and traits with numeric names are bounded like all others.
- An event past `buffer.maxAge` is dropped also when its timer is late, as after a suspended device.
- A trait whose list or object is equal to the one the provider holds is not sent again.

## @priemskiyyy/trace-segment-node 0.1.2 - 2026-12-29

- Traits or a group over 32 KB are left out, and no longer cost the whole batch.

## @priemskiyyy/trace-mixpanel-node 0.1.2 - 2026-12-29

- A user id over 255 characters is refused for groups too, because the membership would land on a profile that others share.

## @priemskiyyy/trace-solid 0.1.2 - 2026-12-29

- What an `onChange` callback reads is no dependency of the effect that made the change.

## @priemskiyyy/trace-svelte 0.1.2 - 2026-12-29

- What an `onChange` callback reads is no dependency of the effect that made the change.

## @priemskiyyy/trace-devtools 0.1.2 - 2026-12-29

- The launcher stays red until somebody looks at the error, also when more events push its row away.
- The Solid wrapper appears in a page that hydrates.
- A plugin made again takes its new `maxEvents`, and a cancelled drag lets go of the panel.

## @priemskiyyy/trace 0.1.1 - 2026-12-14

- Ships the `declare-events`, `trace-runtime`, `identify-users`, `gate-consent`, `track-on-server`, `test-tracking`, `write-adapter` and `migrate-to-trace` agent skills. `npx @tanstack/intent@latest install` adds guidance to load them to an agent config file.

## @priemskiyyy/trace 0.1.0 - 2026-10-30

- First release. `Trace` declares events, sanitizes them, plans identity, gates them by consent, routes them and hands each one to the destinations it was routed to, then answers a receipt for what each destination did.
- Events are declared once as a typed registry, `event()`, `event<TProperties>()` or `event(schema)`; an event a schema refuses never reaches a destination.
- An identity generation starts whenever the user changes or signs out. A destination that holds an identity is reset before the next user is identified, and pending work from the previous generation is dropped instead of sent under the next one.
- `track()` is synchronous and returns a receipt whose `settled` promise never rejects. Outcomes are `submitted`, `dropped`, `skipped`, `failed` and `indeterminate`, each naming the evidence it rests on.
- Consent gates delivery by purpose: a destination receives nothing until every purpose it needs is granted, and where its SDK has a reversible switch, its own collection is off while they are not.
- Redaction by a `redact(key, path)` predicate and size `limits` run before anything is kept, buffered, observed or sent.
- An adapter is a plain `{ name, open }`, and the runtime owns the session's lifecycle. `createMockAdapter` is under `./mock`, and the `testAnalyticsAdapter` conformance suite under `./testing`.
- Trace's own errors are `TraceError`s with a `code`: `INVALID_CONFIGURATION`, `NOT_INITIALIZED`, `UNSUPPORTED`, `INVALID_ANSWER` or `DELIVERY_FAILED`. Only misconfiguration throws.
- Passive, payload-free diagnostics: a snapshot and an event stream that cost nothing while nobody observes them.

## @priemskiyyy/trace-react 0.1.1 - 2026-12-14

- Ships the `react-tracking` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/trace-react 0.1.0 - 2026-10-30

- First release. `TraceProvider`, `useTrace`, `useTraceStatus`, `useDestinationStatus` and `useConsent`.
- The provider owns no lifetime: it never starts, disposes or tracks anything. The status hooks observe only, and read `idle` on the server, with every purpose `unknown`.
- Requires `@priemskiyyy/trace` 0.1 and React 19.2.

## @priemskiyyy/trace-vue 0.1.2 - 2026-12-29

- When a watcher with `flush: "sync"` answers a status with another destination name, the status callback no longer hears the destination that was left.
- What an `onChange` callback reads is no dependency of the effect that made the change.
- The consent ref follows a decision that is made while the component mounts.

## @priemskiyyy/trace-vue 0.1.1 - 2026-12-14

- Ships the `vue-tracking` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/trace-vue 0.1.0 - 2026-10-30

- First release. `TraceProvider`, `useTrace`, `useTraceStatus`, `useDestinationStatus` and `useConsent`, in Vue's composable idiom.
- The provider owns no lifetime. The status composables observe only, and read `idle` on the server and until mounted, so hydration never mismatches.
- Requires `@priemskiyyy/trace` 0.1 and Vue 3.5.

## @priemskiyyy/trace-solid 0.1.1 - 2026-12-14

- Ships the `solid-tracking` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/trace-solid 0.1.0 - 2026-10-30

- First release. `TraceProvider`, `useTrace`, `useTraceStatus`, `useDestinationStatus` and `useConsent`, as Solid primitives.
- The provider owns no lifetime. The status primitives observe only, and read `idle` on the server and until mounted.
- Requires `@priemskiyyy/trace` 0.1 and Solid 1.9.

## @priemskiyyy/trace-svelte 0.1.1 - 2026-12-14

- Ships the `svelte-tracking` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/trace-svelte 0.1.0 - 2026-10-30

- First release. `TraceProvider`, `useTrace`, `useTraceStatus`, `useDestinationStatus` and `useConsent`, over Svelte 5 runes. Ships Svelte sources for the application's compiler.
- The provider owns no lifetime. The status utilities observe only, and read `idle` on the server and until mounted.
- Requires `@priemskiyyy/trace` 0.1 and Svelte 5.7.

## @priemskiyyy/trace-devtools 0.1.1 - 2026-12-14

- Ships the `trace-devtools` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.
- `traceDevtoolsPlugin({ trace, maxEvents })` is a TanStack Devtools plugin, with the id `trace` and the name `Trace`, that renders the inspector in its own pane without the launcher, dock or resize handle and follows the shell's theme. The main entry's plugin is for `TanStackDevtoolsCore` in any framework, and the one under `./react` for `@tanstack/react-devtools`. Closing the pane unmounts the inspector, and reopening it mounts the inspector again with the rows it kept.
- `TraceDevtoolsPanel` mounts the inspector into an element of your own and fills it, with no launcher, close button, dock or resize handle. `mount(element, { theme })` takes `"light"`, `"dark"` or no theme to follow the system; mounting into the same element again only applies the theme, and another element moves the inspector there. It takes `trace` and `maxEvents`, has `unmount()`, `setTrace(trace)` and `setMaxEvents(count)`, and hides values until Show values is on, as the floating inspector does. The `TraceDevtoolsPanelOptions` and `TraceDevtoolsTheme` types are exported.
- `./react` adds a `TraceDevtoolsPanel` component, typed by `TraceDevtoolsPanelProps`, that reads the Trace from its provider, takes `maxEvents` and `theme`, and renders an empty host element on the server.
- A plugin created again for the same Trace, as TanStack Devtools does on every render or configuration change, reuses that Trace's panel and rows, so each inspected Trace has one panel. A plugin for another Trace rendered into the same pane replaces the inspector there instead of mounting a second one.

## @priemskiyyy/trace-devtools 0.1.0 - 2026-10-30

- First release. A framework-independent inspector in a shadow root: destinations with their status, consent decisions by purpose, and a searchable, filterable timeline of every accepted event and what each destination did with it, carrying no event content until values are shown.
- Wrappers under `./react`, `./vue`, `./solid` and `./svelte` that read the Trace from their provider.
- Requires `@priemskiyyy/trace` 0.1 and Svelte 5.29 where the Svelte wrapper is used.

## @priemskiyyy/trace-ampli 0.1.2 - 2026-12-29

- Says whom Amplitude still holds, for [`heldUser: "reset"`](docs/users.md#when-somebody-else-is-signed-in).
- A refused upload of a sign-in, a trait or a group makes the flush answer `failed`.

## @priemskiyyy/trace-ampli 0.1.0 - 2026-10-30

- First release. `fromAmpli` declares events from the Ampli wrapper Amplitude generated from your tracking plan, so canonical names, required and optional properties, literal unions and generated constants are never redefined.
- You pass in the `ampli` object your application loaded; the package imports no SDK.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-amplitude 0.1.2 - 2026-12-29

- Says whom Amplitude still holds, for [`heldUser: "reset"`](docs/users.md#when-somebody-else-is-signed-in), in the browser and on React Native.
- A refused upload of a trait or a group makes the flush answer `failed`.

## @priemskiyyy/trace-amplitude 0.1.1 - 2026-12-14

- Ships the `amplitude-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/trace-amplitude 0.1.0 - 2026-10-30

- First release, for the browser and React Native, which share an API. Each event is one `track` call with its time and its id as `insert_id`, and a plugin added to the SDK files it under the user and device it was tracked with. Identity, groups, consent and flush use Amplitude's own calls.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-amplitude-node 0.1.0 - 2026-10-30

- First release, for `@amplitude/analytics-node`. A server builds one Trace per request or job over the shared SDK; each event is one `track` call for its user and the visitor's device, with its time and its id as `insert_id`, and traits and groups become `identify`, `setGroup` and `groupIdentify` calls for the same ids.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-posthog 0.1.2 - 2026-12-29

- Says whom posthog-js still holds, for [`heldUser: "reset"`](docs/users.md#when-somebody-else-is-signed-in). An anonymous person is nobody.
- A visitor whom the application opted out stays opted out after a sign-out, and one who was opted in stays opted in. PostHog forgets that choice in its reset.

## @priemskiyyy/trace-posthog 0.1.1 - 2026-12-14

- Ships the `posthog-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/trace-posthog 0.1.0 - 2026-10-30

- First release, for posthog-js in the browser. Each event is one `capture` with its timestamp and its id as `uuid`. Identity, person properties, groups and consent use PostHog's own calls.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-posthog-node 0.1.0 - 2026-10-30

- First release, for posthog-node. A server builds one Trace per request or job over the shared client; each event is one `capture` for its user or the visitor's anonymous id, with its memberships as groups, its time and its id as `uuid`, and a sign-in merges the visitor into the user.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-posthog-react-native 0.1.2 - 2026-12-29

- Says whom the client still holds, for [`heldUser: "reset"`](docs/users.md#when-somebody-else-is-signed-in), once its storage is loaded. An anonymous person is nobody.
- A visitor whom the application opted out stays opted out after a sign-out, and one who was opted in stays opted in. PostHog forgets that choice in its reset.
- A flush answers `failed` when PostHog refused an upload that the client had begun itself, and `flushed` when the network cut one and every event arrived all the same.

## @priemskiyyy/trace-posthog-react-native 0.1.0 - 2026-10-30

- First release, for posthog-react-native. Maps each event as `@priemskiyyy/trace-posthog` does, waiting until the client has loaded its storage before it captures.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-mixpanel 0.1.2 - 2026-12-29

- Says whom Mixpanel still holds, for [`heldUser: "reset"`](docs/users.md#when-somebody-else-is-signed-in). Answers nobody while `init` has a `before_identify` hook, which hands Mixpanel another id than yours.

## @priemskiyyy/trace-mixpanel 0.1.0 - 2026-10-30

- First release, for mixpanel-browser. Each event is one `track` call carrying its time and its id, and the user, their traits and their groups become Mixpanel's own identify, profile and group calls.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-mixpanel-node 0.1.0 - 2026-10-30

- First release, for the `mixpanel` package. A server builds one Trace per request or job over the client `init` returned; each event is one request for its user and the visitor's anonymous id, answered once Mixpanel accepted it, and traits and groups become profile and group updates for the user each update names.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-mixpanel-react-native 0.1.0 - 2026-10-30

- First release, for mixpanel-react-native. Each event is one `track` call carrying its time and its id, and the user, their traits and their group memberships become Mixpanel's own identify, profile and group calls.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-segment 0.1.2 - 2026-12-29

- Says whom analytics-next still holds, for [`heldUser: "reset"`](docs/users.md#when-somebody-else-is-signed-in).

## @priemskiyyy/trace-segment 0.1.0 - 2026-10-30

- First release, for analytics-next in the browser. Each event is one `track` call carrying its time and its id as the message id, and the user, their traits and one group type become Segment's own `identify` and `group` calls.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-segment-node 0.1.0 - 2026-10-30

- First release, for `@segment/analytics-node`. A server builds one Trace per request or job over the shared client; each event is one `track` call for its user and the visitor's anonymous id, carrying its time and its id as the message id.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-segment-react-native 0.1.2 - 2026-12-29

- Says whom the client still holds, for [`heldUser: "reset"`](docs/users.md#when-somebody-else-is-signed-in).
- Traits or a group over 32 KB are left out, and no longer cost the whole batch.

## @priemskiyyy/trace-segment-react-native 0.1.0 - 2026-10-30

- First release, for analytics-react-native. Each event is one `track` call whose enrichment sets its time and its id as the message id, and the user, their traits and one group type become Segment's own `identify` and `group` calls.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-rudderstack 0.1.2 - 2026-12-29

- Says whom RudderStack still holds, for [`heldUser: "reset"`](docs/users.md#when-somebody-else-is-signed-in), once it has loaded.

## @priemskiyyy/trace-rudderstack 0.1.0 - 2026-10-30

- First release, for the `RudderAnalytics` browser SDK. Each event is one `track` call carrying its time as the original timestamp, and the user, their traits and one group type become RudderStack's own `identify` and `group` calls.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-google-analytics 0.1.1 - 2026-12-14

- Ships the `google-analytics-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/trace-google-analytics 0.1.0 - 2026-10-30

- First release, for Google Analytics 4 through the `gtag` function and a measurement id. A map typed by your event registry turns each event into the GA4 event you choose, or keeps it from GA4, and every part the map produced that does not fit Google's rules is a loss on the receipt.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-firebase 0.1.0 - 2026-10-30

- First release, for Firebase Analytics on the web. Maps each event to a GA4 event as `@priemskiyyy/trace-google-analytics` does, and holds every user change until Firebase has processed the events tracked before it.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-firebase-react-native 0.1.2 - 2026-12-29

- New option `userProperties`, the names of the user properties your application sets. A reset clears them too, because the native SDK keeps user properties across launches and the adapter knows only those it set in this one. A name Firebase could not have kept throws a `TraceError` with the code `INVALID_CONFIGURATION`.

## @priemskiyyy/trace-amplitude-node 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-console 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-fathom 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-firebase 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-google-analytics 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-heap 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-http 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-mixpanel-react-native 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-plausible 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-posthog-node 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-umami 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-vercel 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-react 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/trace-firebase-react-native 0.1.0 - 2026-10-30

- First release, for React Native Firebase's modular analytics API. Maps each event to a GA4 event as `@priemskiyyy/trace-firebase` does, and answers once the native SDK has taken each event.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-heap 0.1.0 - 2026-10-30

- First release, for the heap.js global. Each event is one `track` call with its context under its properties, and the user and their traits become Heap's own identity and user properties.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-plausible 0.1.0 - 2026-10-30

- First release, for `@plausible-analytics/tracker`. Each event becomes one custom event whose props are its flat properties and context as text. No user, trait or group ever reaches Plausible, which forbids identifiers.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-umami 0.1.0 - 2026-10-30

- First release, for `window.umami`. Each event is one `track` call in its function form, carrying its data and the id of the user it was tracked for, so identity travels with each event and never sticks to the page.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-fathom 0.1.0 - 2026-10-30

- First release, for fathom-client. Fathom keeps an event's name and, when it has one, its value in cents from a function you give the adapter; every property is reported as lost.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-vercel 0.1.0 - 2026-10-30

- First release, for `@vercel/analytics`. Each event is one custom event with as many of its flat properties as your plan keeps; context is not sent.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-console 0.1.0 - 2026-10-30

- First release. `console()` prints each event through the console or an injected writer, exactly as sanitized and redacted as every other destination receives it.
- Requires `@priemskiyyy/trace` 0.1.

## @priemskiyyy/trace-http 0.1.1 - 2026-12-14

- Ships the `http-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/trace-http 0.1.0 - 2026-10-30

- First release. `http({ request })` sends each event once through your own client, and a resolved request is `backend-acknowledged` evidence. Your client keeps the address, authentication, headers, batching, retries and response handling.
- Requires `@priemskiyyy/trace` 0.1.
