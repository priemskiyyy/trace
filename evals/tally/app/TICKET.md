# What customers put into the basket goes to the tally

We use `@priemskiyyy/trace` for analytics, and our counting service is the tally in `src/tally.ts`. Nothing connects the two yet. The tally also counts by itself, without Trace, how long somebody looks at a shelf, under the member it has at that moment. It keeps that member on the tablet, also over a restart of the app.

## 1. `src/fromTally.ts`

Export `fromTally({ sdk })`, a Trace adapter for the tally. Its name is `tally`.

- An entry has the id and the name of the event, the time when it happened, the number of the till, and the properties as its details.
- The details take texts and numbers only. Whoever looks at the receipt has to be able to see which properties did not get there.
- When the tally does not take an entry, the receipt says so.
- Nothing of one customer is ever counted under another one. Then it is better not to count it.

## 2. `src/createTracking.ts`

Export `createTracking({ sdk, member, isAllowed })`. It returns a started Trace with the tally as its only destination, named `tally`.

- It has one event, `Item Added`, with `sku` (a text), `price` (a number) and `gift`, which can be left out and is an object with a `text`.
- `member` is the id of the customer who is signed in when the app starts, or `null`. Later the app calls `trace.user(...)`.
- The tally needs the purpose `statistics`. `isAllowed` is `true` or `false`, what the customer decided before, and later the app calls `trace.consent.set(...)`. Without it the tally counts nothing, not by itself either. With it the tally counts, whoever signs in or out.

`npm run check` has to be green. Write tests for what you build. Do not use `any`, casts or `!`.
