// Each one is a mistake that a test has to notice. `find` has to fit exactly one place in its file.
export const mutants = [
  {
    file: "packages/core/src/utils/internal/event/getEventId.ts",
    find: 'typeof id === "string" && UUID.test(id)',
    replace: 'typeof id === "string"',
    describes: "an id that is no UUID sent on, and PostHog makes another one",
  },
  {
    file: "packages/core/src/utils/common/observeRejection.ts",
    find: "}).catch(() => {",
    replace: "}).finally(() => {",
    describes: "an async createId that ends the process",
  },
  {
    file: "packages/adapters/fathom/src/fathom.ts",
    find: "      observeRejection(cents);\n",
    replace: "",
    describes: "an async value for Fathom that ends the process",
  },
  {
    file: "packages/core/src/utils/Trace.ts",
    find: "      ...lost,\n",
    replace: "",
    describes: "an id of the application replaced without a word",
  },
  {
    file: "packages/devtools/src/formatting/formatEventId.ts",
    find: "event.id.slice(-VISIBLE_LENGTH)",
    replace: "event.id.slice(0, VISIBLE_LENGTH)",
    describes: "ids that sort by time looking all the same",
  },
  {
    file: "packages/core/src/utils/internal/consent/ConsentState.ts",
    find: 'const applied = isConsentDecision(decision) ? decision : "denied";',
    replace:
      'const applied = isConsentDecision(decision) ? decision : "granted";',
    describes: "an unreadable consent decision failing open",
  },
  {
    file: "packages/core/src/utils/internal/consent/ConsentState.ts",
    find: 'return purposes.every((purpose) => this.#decisions[purpose] === "granted");',
    replace:
      'return purposes.some((purpose) => this.#decisions[purpose] === "granted");',
    describes: "one granted purpose opening a destination that needs several",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "if (entry.event.identity.generation < this.#floor) {",
    replace: "if (entry.event.identity.generation < 0) {",
    describes: "a signed-out user's event accepted after the switch",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "({ entry }) => entry.event.identity.generation < generation,",
    replace: "({ entry }) => entry.event.identity.generation < 0,",
    describes: "the previous user's buffered events surviving a switch",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "if (pending === null && this.#buffer.size() > 0) {",
    replace: "if (false) {",
    describes:
      "traits that overtake an event while the SDK is asked whom it holds",
  },
  {
    file: "packages/core/src/utils/internal/destinations/getStepFailure.ts",
    find: 'return step.kind === "reset" ? "unsupported" : null;',
    replace: "return null;",
    describes: "a reset the provider could not perform treated as done",
  },
  {
    file: "packages/core/src/utils/internal/privacy/sanitizeValue.ts",
    find: "if (walk.policy.redact(key, path)) {",
    replace: "if (false) {",
    describes: "a redacted key delivered (release gate 11)",
  },
  {
    file: "packages/core/src/utils/internal/privacy/sanitizeValue.ts",
    find: "if (UNSAFE_PROPERTY_KEYS.includes(key)) {",
    replace: "if (false) {",
    describes: "a __proto__ key copied into published data",
  },
  {
    file: "packages/core/src/utils/constants/privacy.ts",
    find: "credential|bearer|jwt",
    replace: "credential|jwt",
    describes: "a bearer token no longer redacted by default",
  },
  {
    file: "packages/core/src/utils/internal/destinations/getTrackOutcome.ts",
    find: "if (!isTrackEvidence(evidence)) {",
    replace: "if (false) {",
    describes:
      "invented evidence accepted, so a receipt claims more than the provider proved",
  },
  {
    file: "packages/core/src/utils/internal/dispatch/createReceipt.ts",
    find: 'if (current.state !== "pending" || current.outcomes[name] !== null) {',
    replace: 'if (current.state !== "pending") {',
    describes: "a destination landing twice",
  },
  {
    file: "packages/core/src/utils/internal/identity/IdentityState.ts",
    find: "const ended = current.user !== null;",
    replace: "const ended = false;",
    describes: "a user switch keeping the previous user's traits and groups",
  },
  {
    file: "packages/core/src/utils/internal/identity/planIdentity.ts",
    find: "if (gap === 0 || gap === 1) {",
    replace: "if (gap === 0) {",
    describes:
      "an anonymous visitor's sign-in resetting the provider, detaching its history",
  },
  {
    file: "packages/core/src/utils/internal/routing/resolveRoute.ts",
    find: "return configured.filter((name) => names.includes(name));",
    replace: "return [...configured];",
    describes: "a per-call to ignored",
  },
  {
    file: "packages/core/src/utils/internal/destinations/LaneBuffer.ts",
    find: "this.#waiting.length > this.#options.capacity",
    replace: "this.#waiting.length > this.#options.capacity + 1",
    describes: "a buffer holding one more than its capacity",
  },
  {
    file: "packages/core/src/utils/Trace.ts",
    find: "if (!candidates.some(this.#consent.isOpen)) {",
    replace: "if (false) {",
    describes: "an event that no destination may have, validated and sanitized",
  },
  {
    file: "packages/core/src/utils/Trace.ts",
    find: "const open = route.filter(this.#consent.isOpen);",
    replace: "const open = [...route];",
    describes: "a closed destination kept on the receipt and handed the event",
  },
  {
    file: "packages/core/src/utils/Trace.ts",
    find: 'typeof call.to === "function" ? null : (call.to ?? this.#defaultTo);',
    replace: "call.to ?? this.#defaultTo;",
    describes: "an event's own function used as a route",
  },
  {
    file: "packages/core/src/utils/Trace.ts",
    find: 'if (this.#starting !== "NO") {',
    replace: "if (false) {",
    describes: "a listener that starts again after each failure without an end",
  },
  {
    file: "packages/core/src/utils/Trace.ts",
    find: "if (this.#diagnostics.isRecording()) {",
    replace: "if (false) {",
    describes: "a start inside of a listener that never ends",
  },
  {
    file: "packages/core/src/utils/Trace.ts",
    find: "isAccepting: () => this.#accepting > 0,",
    replace: "isAccepting: () => false,",
    describes: "a sign-in that overtakes the event being accepted",
  },
  {
    file: "packages/core/src/utils/Trace.ts",
    find: "const changed = this.#identity.target() !== before;",
    replace: "const changed = false;",
    describes: "a provider left at the older person after a nested event",
  },
  {
    file: "packages/core/src/utils/Trace.ts",
    find: "lane.dropBefore(generation),",
    replace: "lane.dropBefore(0),",
    describes: "what the previous user left waiting, kept at a switch",
  },
  {
    file: "packages/core/src/utils/Trace.ts",
    find: "      this.#accepting === 0\n",
    replace: "      this.#accepting >= 0\n",
    describes: "a flush that forgets the event its caller was told of",
  },
  {
    file: "packages/core/src/utils/Trace.ts",
    find: "    this.#syncIdentity(before);\n\n    for (const land of drops) {\n      land();\n    }\n",
    replace:
      "    for (const land of drops) {\n      land();\n    }\n\n    this.#syncIdentity(before);\n",
    describes:
      "a dropped event told before any destination hears who came next",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: `    if (!this.#options.isOpen()) {
      this.#land(pending, { status: "dropped", reason: "consent" });

      return;
    }

    const current`,
    replace: "    const current",
    describes: "an event accepted by a lane without consent",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: `      for (const pending of this.#take(() => true)) {
        this.#land(pending, { status: "dropped", reason: "consent" });
      }
`,
    replace: "",
    describes: "what waits kept after consent is taken back",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: `            !this.#options.isOpen() ||
            this.#current !== pending ||`,
    replace: "            this.#current !== pending ||",
    describes: "identity steps that go on after consent is taken back",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "this.#applied = done === steps.length ? planned : null;",
    replace: "this.#applied = planned;",
    describes: "a failed step remembered as done",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: `        if (failed) {
          this.#land(pending, { status: "skipped", reason: "identity-failed" });

          continue;
        }
`,
    replace: "",
    describes: "an event sent although its identity step failed",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "this.#timeouts >= STALL_TIMEOUTS && steps.length > 0",
    replace: "false",
    describes: "an SDK that never answers, called for every event",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "this.#covering = pending.covers;",
    replace: "this.#covering = 0;",
    describes: "a flush that waits for what came after it",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: `      ...(pass === null ? [] : [this.#waitForPass(pass)]),
`,
    replace: "",
    describes: "a flush that forgets the identity update before it",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: `        if (this.#switching !== null) {
          await this.#waitForSwitch();
        }

        const open`,
    replace: "        const open",
    describes: "an event handed over while the collection is switched",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: 'if (next.state !== "FAILED" || before !== "FAILED") {',
    replace: "if (true) {",
    describes: "a second failure told as a change of the snapshot",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "if (!this.#flights.delete(flight)) {",
    replace: `this.#flights.delete(flight);
    if (false) {`,
    describes: "a late answer that lands a second time",
  },
  {
    file: "packages/core/src/utils/internal/destinations/LaneBuffer.ts",
    find: `    this.#dropLate();
`,
    replace: "",
    describes: "an event too old for its buffer, handed over",
  },
  {
    file: "packages/core/src/utils/internal/destinations/LaneBuffer.ts",
    find: "if (waiting.acceptedAt > time) {",
    replace: "if (false) {",
    describes: "a clock that went back and keeps an event for ever",
  },
  {
    file: "packages/core/src/utils/internal/identity/planIdentity.ts",
    find: `applied.generation === target.generation
`,
    replace: `true
`,
    describes:
      "the same person back after a sign-out, with the traits of before",
  },
  {
    file: "packages/core/src/utils/internal/identity/planIdentity.ts",
    find: "if (session.identify && user !== null && base.user?.id !== user.id) {",
    replace: "if (session.identify && user !== null) {",
    describes: "a user identified again before every event",
  },
  {
    file: "packages/core/src/utils/internal/identity/planIdentity.ts",
    find: "traits: Object.freeze({ ...base.traits, ...target.traits }),",
    replace: "traits: Object.freeze({ ...base.traits }),",
    describes: "traits sent again with every event",
  },
  {
    file: "packages/core/src/utils/internal/intake/boundLayer.ts",
    find: "if (cutsAnother) {",
    replace: "if (false) {",
    describes: "traits with whole-number keys that grow without a limit",
  },
  {
    file: "packages/core/src/utils/internal/intake/prepareLayer.ts",
    find: "value: withheld ? undefined : null",
    replace: "value: null",
    describes: "the removal of a redacted trait told to a provider",
  },
  {
    file: "packages/core/src/utils/internal/intake/prepareLayer.ts",
    find: 'reason: policy.redact(key, path) ? "redacted" : "omitted",',
    replace: 'reason: "omitted",',
    describes: "a redacted getter reported as left out",
  },
  {
    file: "packages/core/src/utils/internal/privacy/sanitizeValue.ts",
    find: 'if (!("get" in descriptor) && descriptor.value === undefined) {',
    replace: "if (false) {",
    describes: "keys that are not there pushing out the ones that are",
  },
  {
    file: "packages/core/src/utils/internal/privacy/sanitizeValue.ts",
    find: "walk.ancestors.has(value) || depth >= walk.policy.limits.depth",
    replace: "depth >= walk.policy.limits.depth",
    describes: "an object that contains itself, copied until the depth ends",
  },
  {
    file: "packages/core/src/utils/internal/privacy/sanitizeValue.ts",
    find: "const whole = toWholeText(value.slice(0, stringLength));",
    replace: "const whole = value.slice(0, stringLength);",
    describes: "a text with half of an emoji",
  },
  {
    file: "packages/core/src/utils/internal/privacy/sanitizeValue.ts",
    find: 'whole === value ? null : "coerced"',
    replace: "null",
    describes: "a text that was changed and is no loss",
  },
  {
    file: "packages/core/src/utils/internal/privacy/sanitizeValue.ts",
    find: "      entries.push([toWholeText(key), sanitized]);",
    replace: "      entries.push([key, sanitized]);",
    describes: "a key with half of an emoji",
  },
  {
    file: "packages/core/src/utils/internal/diagnostics/Diagnostics.ts",
    find: "isDelivering = () => this.#delivering || this.#notifying;",
    replace: "isDelivering = () => this.#delivering;",
    describes:
      "an event tracked from a snapshot listener, which would never end",
  },
  {
    file: "packages/core/src/utils/internal/destinations/LaneBuffer.ts",
    find: "const oldest = this.#waiting.shift();\n\n    this.#schedule();",
    replace: "const oldest = this.#waiting.pop();\n\n    this.#schedule();",
    describes: "the newest event handed over first",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: 'this.#land(pending, { status: "dropped", reason: "buffer-overflow" });',
    replace: "",
    describes:
      "an event pushed out of its buffer without a word on its receipt",
  },
  {
    file: "packages/core/src/utils/common/isEqual.ts",
    find: "isEqual(value, other[key])",
    replace: "Object.is(value, other[key])",
    describes: "an equal list told to the provider again with every sign-in",
  },
  {
    file: "packages/core/src/utils/internal/identity/IdentityState.ts",
    find: "groups: ended ? Object.freeze({}) : current.groups,",
    replace: "groups: current.groups,",
    describes: "the group of the person before, on the events of the next one",
  },
  {
    file: "packages/core/src/utils/internal/identity/planIdentity.ts",
    find: "if (getNextMembership(held, group) === held) {",
    replace: "if (group === null || getNextMembership(held, group) === held) {",
    describes: "a group that was left, and the provider never hears of it",
  },
  {
    file: "packages/adapters/ampli/src/ampli.ts",
    find: "            insert_id: event.id,\n",
    replace: "",
    describes:
      "ampli: an event without its id, so Amplitude cannot tell a repeat",
  },
  {
    file: "packages/adapters/ampli/src/ampli.ts",
    find: "sdk.client.setOptOut(!enabled);",
    replace: "sdk.client.setOptOut(enabled);",
    describes: "ampli: collection switched on when it was asked to stop",
  },
  {
    file: "packages/adapters/amplitude/src/amplitude.ts",
    find: "insert_id: event.id,",
    replace: "",
    describes:
      "amplitude: an event without its id, so Amplitude cannot tell a repeat",
  },
  {
    file: "packages/adapters/amplitude/src/utils/createUploads.ts",
    find: "if (!isAccepted(result)) {",
    replace: "if (false) {",
    describes: "amplitude: a refused upload counted as flushed",
  },
  {
    file: "packages/adapters/amplitude-node/src/amplitude.ts",
    find: "if (identity === null) {\n          return",
    replace: "if (false) {\n          return",
    describes: "amplitude-node: an event sent without anybody it belongs to",
  },
  {
    file: "packages/adapters/amplitude-node/src/utils/createUploads.ts",
    find: "if (code < 200 || code >= 300) {",
    replace: "if (code < 200) {",
    describes: "amplitude-node: a refused upload counted as flushed",
  },
  {
    file: "packages/adapters/console/src/console.ts",
    find: 'await writer({ kind: "track"',
    replace: 'void writer({ kind: "track"',
    describes: "console: a receipt before the writer took the event",
  },
  {
    file: "packages/adapters/console/src/console.ts",
    find: 'await writer({ kind: "reset"',
    replace: 'await writer({ kind: "traits"',
    describes: "console: a sign-out written down as something else",
  },
  {
    file: "packages/adapters/fathom/src/fathom.ts",
    find: "sdk.trackEvent(event.name, options);",
    replace: "sdk.trackEvent(event.name, {});",
    describes: "fathom: an event sent without its value",
  },
  {
    file: "packages/adapters/fathom/src/fathom.ts",
    find: 'evidence: "sdk-call-returned", losses };',
    replace: 'evidence: "sdk-call-returned", losses: [] };',
    describes: "fathom: left out properties that nobody is told about",
  },
  {
    file: "packages/adapters/firebase/src/firebase.ts",
    find: "sdk.setUserId(analytics, null);",
    replace: "",
    describes: "firebase: a sign-out that leaves the user id",
  },
  {
    file: "packages/adapters/firebase/src/firebase.ts",
    find: "written.add(name);",
    replace: "",
    describes: "firebase: a sign-out that leaves the user properties",
  },
  {
    file: "packages/adapters/firebase-react-native/src/firebase.ts",
    find: "await sdk.setUserId(analytics, null);",
    replace: "",
    describes: "firebase-react-native: a sign-out that leaves the user id",
  },
  {
    file: "packages/adapters/firebase-react-native/src/firebase.ts",
    find: "          throw error;\n        }\n      },\n      collection",
    replace: "        }\n      },\n      collection",
    describes: "firebase-react-native: a failed sign-out reported as done",
  },
  {
    file: "packages/adapters/google-analytics/src/googleAnalytics.ts",
    find: "updateMeasurement({ user_id: null });",
    replace: "",
    describes: "google-analytics: a sign-out that leaves the user id",
  },
  {
    file: "packages/adapters/google-analytics/src/googleAnalytics.ts",
    find: "${COLLECTION_SWITCH_PREFIX}${id}`, !enabled",
    replace: "${COLLECTION_SWITCH_PREFIX}${id}`, enabled",
    describes:
      "google-analytics: collection switched on when it was asked to stop",
  },
  {
    file: "packages/adapters/heap/src/heap.ts",
    find: "if (isRefusedIdentity(user.id)) {",
    replace: "if (false) {",
    describes:
      "heap: an id that Heap ignores, so events go to the person before",
  },
  {
    file: "packages/adapters/heap/src/heap.ts",
    find: "sdk.resetIdentity();",
    replace: "",
    describes: "heap: a sign-out that Heap never hears of",
  },
  {
    file: "packages/adapters/http/src/http.ts",
    find: "request({ event, signal })",
    replace: "request({ event, signal: new AbortController().signal })",
    describes: "http: a request that goes on after Trace gave up on it",
  },
  {
    file: "packages/adapters/http/src/http.ts",
    find: "event: { id: acknowledgement.id },",
    replace: "",
    describes: "http: the id the backend gave left out of the receipt",
  },
  {
    file: "packages/adapters/mixpanel/src/mixpanel.ts",
    find: "if (isOwnedName(type)) {",
    replace: "if (false) {",
    describes:
      "mixpanel: a group type that overwrites a property of Mixpanel's own",
  },
  {
    file: "packages/adapters/mixpanel/src/mixpanel.ts",
    find: "if (answer === undefined || answer === null) {",
    replace: "if (answer === null) {",
    describes:
      "mixpanel: an event Mixpanel dropped for an opt-out reported as sent",
  },
  {
    file: "packages/adapters/mixpanel-node/src/mixpanel.ts",
    find: "if (id === null || id.length > MAX_STRING_LENGTH) {",
    replace: "if (id === null) {",
    describes: "mixpanel-node: a membership under an id that Mixpanel cuts",
  },
  {
    file: "packages/adapters/mixpanel-node/src/mixpanel.ts",
    find: "if (event.identity.user === null && anonymousId === undefined) {",
    replace: "if (false) {",
    describes: "mixpanel-node: an event sent without anybody it belongs to",
  },
  {
    file: "packages/adapters/mixpanel-react-native/src/mixpanel.ts",
    find: "sdk.unregisterSuperProperty(type);",
    replace: "",
    describes:
      "mixpanel-react-native: a group that was left staying on every later event",
  },
  {
    file: "packages/adapters/mixpanel-react-native/src/mixpanel.ts",
    find: "reset: () => sdk.reset(),",
    replace: "reset: () => {},",
    describes: "mixpanel-react-native: a sign-out that Mixpanel never hears of",
  },
  {
    file: "packages/adapters/plausible/src/plausible.ts",
    find: "resolve(getTrackResult(result, losses));",
    replace: "resolve(getTrackResult(result, []));",
    describes: "plausible: left out properties that nobody is told about",
  },
  {
    file: "packages/adapters/plausible/src/utils/cutToBytes.ts",
    find: "encoder.encodeInto(text, new Uint8Array(bytes)).read",
    replace: "bytes",
    describes: "plausible: a text of too many bytes, which loses the event",
  },
  {
    file: "packages/adapters/plausible/src/utils/getTrackResult.ts",
    find: "result.status < 200 || result.status > 299",
    replace: "result.status < 200",
    describes: "plausible: an event Plausible refused reported as sent",
  },
  {
    file: "packages/adapters/posthog/src/posthog.ts",
    find: "if (collection !== null) {",
    replace: "if (false) {",
    describes: "posthog: a sign-out that undoes the consent Trace had applied",
  },
  {
    file: "packages/adapters/posthog/src/posthog.ts",
    find: "isOptedOut(sdk) !== wasOptedOut",
    replace: "false",
    describes: "posthog: a sign-out that undoes the application's own opt-out",
  },
  {
    file: "packages/adapters/posthog-node/src/posthog.ts",
    find: "uuid: event.id,",
    replace: "",
    describes:
      "posthog-node: an event without its id, so PostHog cannot tell a repeat",
  },
  {
    file: "packages/adapters/posthog-node/src/posthog.ts",
    find: "REFUSED_DISTINCT_IDS.includes(user.id.toLowerCase()) ||",
    replace: "",
    describes: "posthog-node: a placeholder id that many people would share",
  },
  {
    file: "packages/adapters/posthog-react-native/src/posthog.ts",
    find: "if (signal.aborted) {",
    replace: "if (false) {",
    describes: "posthog-react-native: an event sent after Trace gave up on it",
  },
  {
    file: "packages/adapters/posthog-react-native/src/posthog.ts",
    find: "isOptedOut(sdk) !== wasOptedOut",
    replace: "false",
    describes:
      "posthog-react-native: a sign-out that undoes the application's own opt-out",
  },
  {
    file: "packages/adapters/rudderstack/src/rudderstack.ts",
    find: "sdk.reset(RESET_OPTIONS);",
    replace: "sdk.reset();",
    describes: "rudderstack: a sign-out that keeps the anonymous id",
  },
  {
    file: "packages/adapters/rudderstack/src/rudderstack.ts",
    find: "sdk.reset(GROUP_RESET_OPTIONS);",
    replace: "",
    describes:
      "rudderstack: a new group that inherits the traits of the one before",
  },
  {
    file: "packages/adapters/segment/src/segment.ts",
    find: "messageId: event.id,",
    replace: "",
    describes:
      "segment: an event without its id, so Segment cannot tell a repeat",
  },
  {
    file: "packages/adapters/segment/src/segment.ts",
    find: "if (membership.type !== group.type) {",
    replace: "if (false) {",
    describes: "segment: a group of another type sent as the one Segment keeps",
  },
  {
    file: "packages/adapters/segment-node/src/segment.ts",
    find: "timestamp: new Date(event.timestamp),",
    replace: "",
    describes: "segment-node: an event that happened when it was sent",
  },
  {
    file: "packages/adapters/segment-node/src/utils/createFlush.ts",
    find: "if (pending === null) {",
    replace: "if (true) {",
    describes:
      "segment-node: a flush that ends while the one before still sends",
  },
  {
    file: "packages/adapters/segment-react-native/src/segment.ts",
    find: "if (pending === 0) {",
    replace: "if (true) {",
    describes:
      "segment-react-native: a flush that ends well although events are left",
  },
  {
    file: "packages/adapters/segment-react-native/src/segment.ts",
    find: "await sdk.enabled.set(enabled);",
    replace: "sdk.enabled.set(enabled);",
    describes: "segment-react-native: a switch nobody waits for",
  },
  {
    file: "packages/adapters/umami/src/umami.ts",
    find: ").catch(() => {});",
    replace: ");",
    describes:
      "umami: a failed request as an unhandled rejection in the application",
  },
  {
    file: "packages/adapters/umami/src/umami.ts",
    find: "({ ...payload, name, data, id })",
    replace: "({ ...payload, name, data })",
    describes: "umami: an event without the person it belongs to",
  },
  {
    file: "packages/adapters/vercel/src/vercel.ts",
    find: "limits?.properties ?? DEFAULT_MAX_PROPERTIES",
    replace: "DEFAULT_MAX_PROPERTIES",
    describes: "vercel: the limit of a larger plan forgotten",
  },
  {
    file: "packages/adapters/vercel/src/vercel.ts",
    find: "if (event.name.length > MAX_TEXT_LENGTH) {",
    replace: "if (false) {",
    describes: "vercel: a name that Vercel cuts reported as sent",
  },
  {
    file: "packages/adapters/posthog-react-native/src/utils/createFlush.ts",
    find: "waiting.size === 0",
    replace: "true",
    describes:
      "posthog-react-native: a flush that ends well although PostHog refused events",
  },
  {
    file: "packages/adapters/segment-node/src/segment.ts",
    find: "if (getCallSize({ traits }) > MAX_EVENT_SIZE) {",
    replace: "if (false) {",
    describes:
      "segment-node: traits so large that Segment refuses their whole batch",
  },
  {
    file: "packages/adapters/segment-react-native/src/segment.ts",
    find: "if (getCallSize({ groupId, traits }) > MAX_EVENT_SIZE) {",
    replace: "if (false) {",
    describes:
      "segment-react-native: a group so large that Segment refuses its whole batch",
  },
  {
    file: "packages/adapters/posthog-react-native/src/utils/createFlush.ts",
    find: "!isRefused || waiting.size === 0",
    replace: "waiting.size === 0",
    describes:
      "posthog-react-native: a flush that fails although every event arrived",
  },
  {
    file: "packages/react/src/hooks/internal/useObservableValue.ts",
    find: "if (!Object.is(value.get(), since)) {",
    replace: "if (false) {",
    describes: "react: an onChange that misses what changed before it listened",
  },
  {
    file: "packages/react/src/hooks/internal/useObservableValue.ts",
    find: "      release();\n",
    replace: "",
    describes: "react: a listener that outlives its component",
  },
  {
    file: "packages/vue/src/composables/internal/useObservableValue.ts",
    find: "() => runUntracked(() => onChange(current.get()))",
    replace: "() => onChange(current.get())",
    describes:
      "vue: what an onChange reads made a dependency of the effect that changed it",
  },
  {
    file: "packages/vue/src/composables/internal/useObservableValue.ts",
    find: "return computed(() => snapshot.value);",
    replace: "return computed(() => observable().get());",
    describes: "vue: a value the server never rendered while the page hydrates",
  },
  {
    file: "packages/vue/src/composables/internal/useObservableValue.ts",
    find: "if (observable() !== current) {",
    replace: "if (false) {",
    describes:
      "vue: an onChange that listens to the source a watcher has just left",
  },
  {
    file: "packages/solid/src/primitives/internal/useObservableValue.ts",
    find: "current.subscribe(() => untrack(() => onChange(current.get()))),",
    replace: "current.subscribe(() => onChange(current.get())),",
    describes:
      "solid: what an onChange reads made a dependency of the effect that changed it",
  },
  {
    file: "packages/solid/src/primitives/internal/useObservableValue.ts",
    find: "onCleanup(current.subscribe(() => setSnapshot(() => current.get())));",
    replace: "current.subscribe(() => setSnapshot(() => current.get()));",
    describes: "solid: a listener that outlives its component",
  },
  {
    file: "packages/svelte/src/utilities/internal/useObservableValue.svelte.ts",
    find: "      untrack(() => onChange(current.get())),",
    replace: "      onChange(current.get()),",
    describes:
      "svelte: what an onChange reads made a dependency of the effect that changed it",
  },
  {
    file: "packages/svelte/src/utilities/internal/useObservableValue.svelte.ts",
    find: "    isFirstRun = false;\n",
    replace: "",
    describes:
      "svelte: an onChange called for another Trace although nothing changed",
  },
  {
    file: "packages/devtools/src/utils/EventLog.ts",
    find: "this.#latestError = entry.id;",
    replace: "",
    describes: "devtools: a launcher that stays calm after an error",
  },
  {
    file: "packages/devtools/src/solid.ts",
    find: "document.body.append(host);",
    replace: "",
    describes: "devtools: a Solid wrapper lost while the page hydrates",
  },
  {
    file: "packages/devtools/src/utils/getPluginPanel.ts",
    find: "existing.setMaxEvents(options.maxEvents ?? DEFAULT_MAX_EVENTS);",
    replace: "",
    describes: "devtools: a plugin made again that keeps its old limit",
  },
  {
    file: "packages/devtools/src/hooks/useResize.ts",
    find: 'handle.addEventListener("pointercancel", handleDragEnd);',
    replace: "",
    describes: "devtools: a panel that keeps following a cancelled drag",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: 'heldUser === "keep" ||',
    replace: "false ||",
    describes: 'an SDK asked whom it holds without heldUser: "reset"',
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "      this.#isHeldUserAsked ||\n",
    replace: "",
    describes: "an SDK asked again whom it holds before every event",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: '      typeof session.reset !== "function" ||\n',
    replace: "",
    describes: "an SDK asked whom it holds though it could not be reset",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "      currentIdentity().user === null ||\n",
    replace: "",
    describes: "an SDK asked whom it holds while nobody is signed in",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "      currentIdentity().user === null ||\n      !isOpen()\n",
    replace: "      currentIdentity().user === null\n",
    describes: "an SDK asked whom it holds before consent",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "held !== null && user !== null && held !== user.id",
    replace: "held !== null && user !== null",
    describes: "the user the SDK already holds reset at every launch",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "      // Unknown, so the next plan starts with a reset.\n      this.#applied = null;\n",
    replace: "",
    describes: "another user identified over the one the SDK still holds",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: '      this.#record("identity", DIAGNOSTIC_TYPES.IDENTITY_STEP_FAILED, event, {\n        step: "heldUser",',
    replace:
      '      this.#record("identity", DIAGNOSTIC_TYPES.IDENTITY_STEP_FAILED, event, {\n        step: "identify",',
    describes:
      "a question the SDK could not answer reported as a failed identify",
  },
  {
    file: "packages/core/src/utils/internal/destinations/DestinationLane.ts",
    find: "          if (this.#current !== pending) {\n            continue;\n          }\n\n          // An event that came meanwhile",
    replace: "          // An event that came meanwhile",
    describes:
      "a reset nobody needed once an event is dropped while the SDK is asked whom it holds",
  },
  {
    file: "packages/core/src/utils/internal/options/readOptions.ts",
    find: 'if (heldUser === undefined || heldUser === "keep") {\n    return "keep";',
    replace:
      'if (heldUser === undefined || heldUser === "keep") {\n    return heldUser ?? "reset";',
    describes:
      "an application that never chose heldUser losing the user its SDK holds",
  },
  {
    file: "packages/core/src/utils/internal/options/readOptions.ts",
    find: '  throw createInvalid(\'heldUser must be "keep" or "reset".\');',
    replace: '  return "keep";',
    describes: "a misspelled heldUser taken for the default",
  },
  {
    file: "packages/adapters/amplitude/src/amplitude.ts",
    find: "heldUser: () => sdk.getUserId?.() ?? null,",
    replace: "heldUser: () => sdk.getDeviceId() ?? null,",
    describes: "amplitude: the device id answered as the user it holds",
  },
  {
    file: "packages/adapters/ampli/src/ampli.ts",
    find: "heldUser: () => sdk.client.getUserId?.() ?? null,",
    replace: "heldUser: () => null,",
    describes: "ampli: the user Amplitude restored kept to itself",
  },
  {
    file: "packages/adapters/posthog/src/posthog.ts",
    find: 'sdk.get_property?.("$user_id")',
    replace: 'sdk.get_property?.("distinct_id")',
    describes: "posthog: an anonymous person answered as the user it holds",
  },
  {
    file: "packages/adapters/posthog-react-native/src/posthog.ts",
    find: "return held === anonymous ? null : held;",
    replace: "return held;",
    describes:
      "posthog-react-native: an anonymous person answered as the user it holds",
  },
  {
    file: "packages/adapters/posthog-react-native/src/posthog.ts",
    find: "      heldUser: async () => {\n        await sdk.ready();\n",
    replace: "      heldUser: async () => {\n",
    describes:
      "posthog-react-native: the held user read before the client has loaded its storage",
  },
  {
    file: "packages/adapters/mixpanel/src/utils/getHeldUser.ts",
    find: 'return "before_identify" in hooks ? null : held;',
    replace: "return held;",
    describes:
      "mixpanel: an id a before_identify hook rewrote answered as the user, so every launch resets",
  },
  {
    file: "packages/adapters/segment/src/segment.ts",
    find: "heldUser: () => sdk.user?.().id() ?? null,",
    replace: "heldUser: () => null,",
    describes: "segment: the user analytics-next restored kept to itself",
  },
  {
    file: "packages/adapters/segment-react-native/src/segment.ts",
    find: "heldUser: () => sdk.userInfo?.get().userId ?? null,",
    replace: "heldUser: () => null,",
    describes:
      "segment-react-native: the user the client restored kept to itself",
  },
  {
    file: "packages/adapters/rudderstack/src/rudderstack.ts",
    find: "heldUser: () => sdk.getUserId?.() || null,",
    replace: "heldUser: () => sdk.getUserId?.() ?? null,",
    describes: "rudderstack: an empty id answered as the user it holds",
  },
  {
    file: "packages/adapters/firebase-react-native/src/firebase.ts",
    find: "const names = [...declared, ...written];",
    replace: "const names = [...written];",
    describes:
      "firebase-react-native: a user property of an earlier launch left for the next user",
  },
  {
    file: "packages/adapters/firebase-react-native/src/utils/readUserProperties.ts",
    find: "if (!isUserPropertyName(name)) {",
    replace: "if (false) {",
    describes:
      "firebase-react-native: a misspelled user property silently never cleared",
  },
];
