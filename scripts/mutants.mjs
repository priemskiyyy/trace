// Each one is a mistake that a test has to notice. `find` has to fit exactly one place in its file.
export const mutants = [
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
];
