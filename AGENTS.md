# Agent guide

Trace is a typed, provider-independent product analytics runtime with provider
adapters. Its siblings are Flare, Silo and Simulcast, and it follows their
conventions. Before changing code, read `CONTRIBUTING.md` for layout, style and
the adapter rules, `docs/internals/architecture.md` for the invariants, and the
tests beside the file you touch. Where this file and `CONTRIBUTING.md` differ,
`CONTRIBUTING.md` wins.

- The model: one `Trace` per application over named `destinations`. The core
  owns validation, sanitizing, identity generations and identity planning,
  consent, routing, buffering, deadlines, receipts and diagnostics. An adapter
  translates one sanitized event for one provider and nothing more. The core
  never branches on an adapter name.
- The promises about people come first. Without consent nothing is kept,
  checked or sent, for each destination on its own. An event belongs to the
  person who was there when it happened, also when it leaves later. Identity
  steps and events keep their order in each destination. Every event ends in
  one receipt. What `redact` names is nowhere in what leaves.
- An adapter only ever receives data the core already sanitized. Provider SDKs
  are injected by the application and typed structurally, so an adapter
  package imports no provider SDK. A fake is modelled on a named version of
  its SDK: read that source in `node_modules` before you change either.
- Trace never throws into the host application at runtime. Only programming
  mistakes throw, and `CONTRIBUTING.md` lists every one of them.
- A public name, type or answer changes only when the owner says so, also to
  fix a bug. Write the question down, with what you recommend.
- Style: `CONTRIBUTING.md` has the rules, and ESLint enforces what it can. No
  inline comment can switch a rule off. The ones that are easy to miss: no
  `as`, no `readonly`, no `switch`, no logical assignment, no generic guard
  helpers, one arrow function per file, handlers named `handle*`, `src/...`
  imports, and comments only for what the code cannot say.
- A new test is watched failing before it is trusted. When the implementation
  came first, break it on purpose and confirm the test goes red. A mistake
  worth remembering goes into `scripts/mutants.mjs`.
- `docs/verification.md` says what never ran. Move a line from there only when
  it really ran, and never call a fake or a simulator a device.
- Use plain punctuation and no em dashes in code, comments, prose and commit
  messages.
- Verify with `pnpm check`. Do not commit, push or publish unless asked, and
  never add an agent attribution trailer or footer anywhere.
