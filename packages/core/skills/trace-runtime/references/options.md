# Trace options

`new Trace(options)` reads every option once. Durations are milliseconds, and an option set to `undefined` keeps its default.

| Option             | Default                                                              | Meaning                                                                                                                                |
| ------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `events`           | Required                                                             | The registry (declare-events)                                                                                                          |
| `destinations`     | Required                                                             | Adapters by destination name. The names type `to`, `consent`, receipts and `destination`                                               |
| `schema`           | None                                                                 | Validators for traits and group traits (declare-events)                                                                                |
| `defaults.to`      | Every destination                                                    | A list of names, or a function of the finished event                                                                                   |
| `defaults.context` | None                                                                 | Context every event carries, across user changes                                                                                       |
| `consent`          | None                                                                 | The purposes each destination needs (gate-consent)                                                                                     |
| `privacy.redact`   | `isSensitiveKey`                                                     | A function `(key, path) => boolean`. A key it names is removed wherever it appears                                                     |
| `privacy.limits`   | `depth: 6`, `breadth: 50`, `stringLength: 2000`, `totalSize: 200000` | Bounds on properties, context, traits and group traits                                                                                 |
| `buffer`           | `capacity: 100`, `maxAge: 30000`                                     | Events each destination holds until it is ready                                                                                        |
| `timeout`          | 5000                                                                 | How long one provider call may take                                                                                                    |
| `heldUser`         | `"keep"`                                                             | `"reset"` resets an SDK that still holds another user from an earlier launch, before the user signed in is identified (identify-users) |
| `now`              | `Date.now`                                                           | The clock, for tests                                                                                                                   |

The constructor throws `TraceError` `INVALID_CONFIGURATION` for options that cannot work, and the message names the option. An example is `consent` or `defaults.to` naming a destination you never configured.
