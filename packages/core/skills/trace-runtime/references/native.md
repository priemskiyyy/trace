# Native provider access

## Reach the provider SDK through `native`

Use it for what an adapter does not wrap, such as feature flags or reading a client id.

```ts
import { trace } from "src/trace";

export const getBackendRequest = () => trace.destination("backend").native;
```

- `native` is the SDK the adapter was given, typed as you passed it. It is `null` until the destination is ready, and again once it fails or the Trace is disposed, so read it at the moment of use.
- Calls made on it bypass routing, consent, redaction and receipts. What you set through it is yours to clear.
- `trace.destination(name)` for a name you never configured throws `TraceError` `INVALID_CONFIGURATION`. The types refuse it first.

## Common Mistakes

### HIGH: Copying `native` at startup

Wrong:

```ts
import { trace } from "src/trace";

const { native } = trace.destination("backend");

export const getBackendRequest = () => native;
```

Correct:

```ts
import { trace } from "src/trace";

export const getBackendRequest = () => trace.destination("backend").native;
```

`native` is read when the property is accessed. A copy taken at startup stays `null` if the destination was not ready yet. Source: docs/native-access.md.
