# Do the skills help?

`run.mjs` gives an agent that has never seen this repository a small app and one ticket, with the skills of the package or without them. Tests that the agent does not see grade the work. `pnpm test:evals` proves that the ticket can be solved and that the app does not solve it by itself. The runs with agents are made by hand.

## What came out

One round with a small model, two runs with the skills and two without. Four runs show a tendency at most, never a rate.

| Ticket  | About                                                                                               | With the skills | Without them         |
| ------- | --------------------------------------------------------------------------------------------------- | --------------- | -------------------- |
| `tally` | an adapter over an SDK that keeps its user, forgets its consent in a reset and has to be waited for | 9 of 9, twice   | 5 of 9 and 5 of 9 \* |

- Both runs without the skills skipped every event of a customer who is not signed in as `unidentified`. The ticket says that the tally counts whoever signs in or out. The type offered the word without a meaning, so they took it. Four of the nine tests fail over that one decision. The type says now what the word is for.
- What the ticket was built around, all four got right: the item of one customer that the till answers for too late, the reset that pauses the tally, and the customer from before the restart.
- \* One of the two read `isAllowed` as a function, so all its tests failed. The ticket did not say that it is `true` or `false`, and it does now. The number is that of the same work with this one call changed.
- One test wanted `gift` as a loss. A run put `gift.text` into the details instead, which is as good, so the test takes both now. That was changed before the other runs were graded.
- `write-adapter` got two sentences while the ticket was written, before the runs: what to do after a reset that forgets the consent, and what once the signal aborted. So the skills were not written without the ticket in mind.
- The agents were started from a session inside this repository, and its `AGENTS.md` may have been in front of them. These runs are not as clean as an agent on another machine.
