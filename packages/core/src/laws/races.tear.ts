import { assert, choice, expect, host, test } from "@anomaly/tear/mbt";
import type { Choice } from "@anomaly/tear/mbt";
import { ManualTime } from "src/laws/ManualTime.fixture";
import type { AnalyticsAdapter } from "src/types/AnalyticsAdapter";
import type { FlushResult } from "src/types/FlushResult";
import type { Receipt } from "src/types/Receipt";
import type { TrackedEvent } from "src/types/TrackedEvent";
import type { TrackResult } from "src/types/TrackResult";
import { assertUnreachable } from "src/utils/common/assertUnreachable";
import { createDeferred } from "src/utils/common/createDeferred";
import { event } from "src/utils/event";
import { Trace } from "src/utils/Trace";

/*
 * Who answers first. A provider answers late, never or with an error, to an event, an identity step,
 * the question whom it still holds, a switch of its collection and a flush, and in between the person changes, consent is taken back,
 * the buffer is full, time runs out and everything ends.
 *
 * Tear picks the order, and shortens what fails. What it checks is what stays true whatever the order
 * was: consent.md, users.md ("What each provider receives"), receipts.md and flush.md.
 */

type Which = "oldest" | "newest";
type How = "accepts" | "rejects";

type Act =
  | { op: "start" }
  | { op: "repair" }
  | { op: "relaunch"; left: "mallory" | null }
  | { op: "person"; id: string | null }
  | { op: "trait" }
  | { op: "track" }
  | { op: "consent"; decision: "granted" | "denied" }
  | { op: "answer"; which: Which; how: How }
  | { op: "flush"; timeout: number }
  | { op: "pass"; ms: number }
  | { op: "dispose" };

type Question = {
  about: "track" | "identity" | "held" | "collection" | "flush";
  since: number;
  answer: (how: How) => void;
};

type Tracked = {
  receipt: Receipt<"product">;
  person: string | null;
  plan: number | null;
  first: string | null;
};

type Flushed = {
  startedAt: number;
  timeout: number;
  result: { drained: boolean; status: string } | null;
  /** Whether everything before it had an outcome when it said so. */
  wasTrue: boolean;
};

const TIMEOUT = 5_000;
const MAX_AGE = 8_000;

const SUBMITTED: TrackResult = {
  status: "submitted",
  evidence: "backend-acknowledged",
};

const FLUSHED: FlushResult = { status: "flushed" };

const describe = (receipt: Receipt) => {
  const status = receipt.status.get();

  return status.state === "pending" ? null : JSON.stringify(status);
};

const createApp = () => {
  const time = new ManualTime();

  time.install();

  const problems: string[] = [];
  const tracked: Tracked[] = [];
  const flushes: Flushed[] = [];
  let questions: Question[] = [];
  const collected = new Set<string>();
  const filed: string[] = [];
  let isRepaired = false;
  let isDisposed = false;
  let isGranted = false;
  let person: string | null = null;
  let plan: number | null = null;
  let plans = 0;
  let switching: { since: number; isSettled: boolean } | null = null;

  // An event may be handed over before `track` returned its receipt.
  let current: Pick<Tracked, "person" | "plan"> | null = null;

  /** What the provider holds. After a step that failed or never answered, nobody can know until a reset worked. */
  let held: {
    person: string | null;
    plan: unknown;
    isKnown: boolean;
  } = { person: null, plan: null, isKnown: true };

  /** Mallory, whom an earlier launch left with the provider: whether Trace could know of her. */
  let stranger: "unasked" | "named" | "unnamed" | null = null;
  let canName = false;
  let askedAt: number | null = null;
  let isOpened = false;

  const blame = (law: string) => {
    if (!problems.includes(law)) {
      problems.push(law);
    }
  };

  const ask = <TAnswer>(about: Question["about"], accepted: TAnswer) => {
    const deferred = createDeferred<TAnswer>();

    const question: Question = {
      about,
      since: time.now,
      answer: (how) => {
        questions = questions.filter((other) => other !== question);

        if (how === "accepts") {
          deferred.resolve(accepted);
        } else {
          deferred.reject(new Error("refused"));
        }
      },
    };

    questions = [...questions, question];

    return deferred.promise;
  };

  const checkCall = () => {
    if (!isGranted) {
      blame("without consent a provider hears nothing");
    }

    if (isDisposed) {
      blame("after the end a provider hears nothing");
    }

    if (
      switching !== null &&
      !switching.isSettled &&
      time.now - switching.since < TIMEOUT
    ) {
      blame("nothing goes to a provider while its collection is switched");
    }
  };

  const hearStep = async (next: Omit<typeof held, "isKnown">) => {
    checkCall();

    const isReset = next.person === null && next.plan === null;
    const isKnown = held.isKnown || isReset;

    if (isReset) {
      collected.add(
        stranger === "named" ? "a stranger was reset" : "a provider was reset",
      );
      stranger = null;
    }

    held = { ...next, isKnown: false };

    const mine = held;
    const since = time.now;

    await ask("identity", undefined);

    // A later step has taken over, or Trace has given up on this one.
    if (held === mine && time.now - since < TIMEOUT) {
      held.isKnown = isKnown;
    }
  };

  const nameHeldUser = async () => {
    checkCall();

    if (askedAt !== null) {
      blame("a provider is asked once whom it holds");
    }

    askedAt = time.now;

    const since = askedAt;
    const { person: heldPerson } = held;

    try {
      await ask("held", undefined);
    } catch (error) {
      stranger = stranger === null ? null : "unnamed";

      throw error;
    }

    if (stranger !== null) {
      stranger = time.now - since < TIMEOUT ? "named" : "unnamed";
    }

    return heldPerson;
  };

  const file = ({ id, identity }: TrackedEvent) => {
    checkCall();

    filed.push(id);

    // Trace has given up on the answer.
    if (
      stranger === "unasked" &&
      askedAt !== null &&
      time.now - askedAt >= TIMEOUT
    ) {
      stranger = "unnamed";
    }

    const owner = tracked.find(({ receipt }) => receipt.id === id) ?? current;

    if (owner === null) {
      blame("an event that nobody tracked");

      return;
    }

    if ((identity.user?.id ?? null) !== owner.person) {
      blame("an event carries the person who was there");
    }

    if (!held.isKnown) {
      blame("nothing is filed while nobody knows whom the provider holds");
    } else if (stranger === "named") {
      blame("a stranger the provider named is reset before anything is filed");
    } else if (stranger === "unasked" && owner.person !== null) {
      blame(
        "a provider is asked before somebody is identified over a stranger",
      );
    } else if (stranger !== null && owner.person === null) {
      collected.add("an event was filed under a stranger");
    } else if (held.person !== owner.person) {
      blame("an event is filed under the person who was there");
    } else if (stranger === null && held.plan !== owner.plan) {
      blame("an event is filed with the traits of its moment");
    }

    if (person !== owner.person) {
      collected.add("somebody signed in before it was sent");
    }
  };

  const adapter: AnalyticsAdapter<null> = {
    name: "product",
    open: () => {
      if (!isRepaired) {
        throw new Error("not set up yet");
      }

      isOpened = true;

      return {
        native: null,
        track: (next) => {
          file(next);

          return ask("track", SUBMITTED);
        },
        identify: ({ user }) => hearStep({ ...held, person: user.id }),
        traits: ({ set, remove }) =>
          hearStep({
            ...held,
            plan: remove.includes("plan") ? null : (set["plan"] ?? held.plan),
          }),
        reset: () => hearStep({ person: null, plan: null }),
        ...(canName ? { heldUser: nameHeldUser } : {}),
        collection: async () => {
          const mine = { since: time.now, isSettled: false };

          switching = mine;

          try {
            await ask("collection", undefined);
          } finally {
            mine.isSettled = true;
          }
        },
        flush: () => ask("flush", FLUSHED),
      };
    },
  };

  const trace = new Trace({
    events: { Tapped: event() },
    destinations: { product: adapter },
    consent: { product: ["analytics"] },
    buffer: { capacity: 3, maxAge: MAX_AGE },
    timeout: TIMEOUT,
    heldUser: "reset",
    now: () => time.now,
  });

  const flush = async (timeout: number) => {
    const before = tracked.slice();

    const entry: Flushed = {
      startedAt: time.now,
      timeout,
      result: null,
      wasTrue: true,
    };

    flushes.push(entry);

    const { drained, destinations } = await trace.flush({ timeout });

    entry.result = {
      drained,
      status: destinations["product"]?.status ?? "none",
    };
    entry.wasTrue =
      !drained || before.every(({ receipt }) => describe(receipt) !== null);
  };

  const perform = (act: Act) => {
    if (act.op === "start") {
      trace.start();
    } else if (act.op === "repair") {
      isRepaired = true;
    } else if (act.op === "relaunch") {
      if (!isOpened) {
        canName = true;
        held = { person: act.left, plan: act.left, isKnown: true };
        stranger = act.left === null ? null : "unasked";
      }
    } else if (act.op === "person") {
      if (!isDisposed && person !== act.id) {
        plan = person === null ? plan : null;
        person = act.id;
      }

      trace.user(act.id === null ? null : { id: act.id });
    } else if (act.op === "trait") {
      plans += 1;
      plan = isDisposed ? plan : plans;
      trace.traits({ plan: plans });
    } else if (act.op === "track") {
      current = { person, plan };
      tracked.push({ ...current, receipt: trace.track("Tapped"), first: null });
      current = null;
    } else if (act.op === "consent") {
      isGranted = act.decision === "granted";
      trace.consent.set({ analytics: act.decision });
    } else if (act.op === "answer") {
      questions.at(act.which === "oldest" ? 0 : -1)?.answer(act.how);
    } else if (act.op === "flush") {
      flush(act.timeout).catch((error: unknown) => {
        blame(`a flush rejected with ${String(error)}`);
      });
    } else if (act.op === "pass") {
      time.pass(act.ms);
    } else if (act.op === "dispose") {
      isDisposed = true;
      trace.dispose();
    } else {
      assertUnreachable(act);
    }
  };

  const act = async (next: Act) => {
    try {
      perform(next);
    } catch (error) {
      blame(`${next.op} threw ${String(error)}`);
    }

    // An answer needs a few turns until the next step is called or the receipt says so.
    for (let turn = 0; turn < 30; turn += 1) {
      await Promise.resolve();
    }

    for (const entry of tracked) {
      const now = describe(entry.receipt);

      if (entry.first !== null && entry.first !== now) {
        blame("a receipt never changes after its end");
      }

      entry.first = entry.first ?? now;

      for (const said of [
        "identity-failed",
        "identity-changed",
        "buffer-overflow",
        "buffer-expired",
        '"consent"',
        "timeout",
      ]) {
        if (now?.includes(said) === true) {
          collected.add(said);
        }
      }
    }

    const [product] = trace.diagnostics.get().destinations;

    if (!isGranted && !isDisposed && product?.buffered !== 0) {
      blame("without consent nothing is kept");
    }
  };

  return {
    act,
    close: () => {
      trace.dispose();
      time.restore();
    },
    observe: () => ({
      problems: [...problems],
      collected: [...collected],
      pending: tracked.filter(({ first }) => first === null).length,
      isTwice: new Set(filed).size !== filed.length,
      flushes: flushes.map((entry) => ({ ...entry })),
      now: time.now,
      timers: time.waiting,
      isDisposed,
    }),
  };
};

type App = ReturnType<typeof createApp>;

const application = host<App, Act, null, ReturnType<App["observe"]>>({
  open: () => createApp(),
  act: async (app, act) => {
    await app.act(act);

    return null;
  },
  observe: (app) => app.observe(),
  close: (app) => app.close(),
});

const CHOICES: Choice<Act>[] = [
  choice<Act>({ op: "start" }, 12),
  choice<Act>({ op: "repair" }, 8),
  choice<Act>({ op: "relaunch", left: "mallory" }, 8),
  choice<Act>({ op: "relaunch", left: null }, 1),
  choice<Act>({ op: "person", id: "ada" }, 6),
  choice<Act>({ op: "person", id: "bob" }, 5),
  choice<Act>({ op: "person", id: null }, 4),
  choice<Act>({ op: "trait" }, 5),
  choice<Act>({ op: "track" }, 24),
  choice<Act>({ op: "consent", decision: "granted" }, 14),
  choice<Act>({ op: "consent", decision: "denied" }, 3),
  choice<Act>({ op: "answer", which: "oldest", how: "accepts" }, 26),
  choice<Act>({ op: "answer", which: "newest", how: "accepts" }, 12),
  choice<Act>({ op: "answer", which: "oldest", how: "rejects" }, 4),
  choice<Act>({ op: "answer", which: "newest", how: "rejects" }, 3),
  choice<Act>({ op: "flush", timeout: 2_000 }, 7),
  choice<Act>({ op: "flush", timeout: 0 }, 2),
  choice<Act>({ op: "pass", ms: 1 }, 5),
  choice<Act>({ op: "pass", ms: 1_999 }, 5),
  choice<Act>({ op: "pass", ms: 5_000 }, 4),
  choice<Act>({ op: "pass", ms: 8_000 }, 2),
  choice<Act>({ op: "dispose" }, 2),
];

export default test<Act, undefined, { application: typeof application }>({
  id: "who-answers-first",
  description:
    "Late, wrong and missing answers to events, identity steps, collection switches, flushes and the question whom a provider still holds, while people and consent change: nobody gets the event of another, nothing goes out without consent, a receipt ends once, and a flush ends in time and says what is true.",
  maxSteps: 50,
  hosts: { application },
  cover: {
    "identity-failed": 5,
    "identity-changed": 3,
    "buffer-overflow": 3,
    '"consent"': 3,
    timeout: 3,
    "a stranger was reset": 3,
    "a flush was drained": 3,
    "a flush ran out of time": 3,
  },
  choices: () => CHOICES,
  act: ({ hosts }, act) => {
    hosts.application.send(act);
  },
  check: (world) => {
    const seen = world.snapshots.application;
    const { flushes, now } = seen;
    const waiting = flushes.filter(({ result }) => result === null);

    for (const label of seen.collected) {
      world.collect(label);
    }

    if (flushes.some(({ result }) => result?.status === "timeout")) {
      world.collect("a flush ran out of time");
    }

    if (flushes.some(({ result }) => result?.drained === true)) {
      world.collect("a flush was drained");
    }

    expect(seen.problems, "every promise about people holds").toEqual([]);
    assert(!seen.isTwice, "a destination gets an event once");
    assert(
      flushes.every(({ wasTrue }) => wasTrue),
      "a flush that says drained is right",
    );

    // The timeout bounds the wait, whatever the provider does. One of 0 ends as soon as any time passes.
    assert(
      waiting.every(
        ({ startedAt, timeout }) =>
          now === startedAt || now - startedAt < timeout,
      ),
      "a flush ends in time",
    );
    assert(
      !seen.isDisposed || seen.pending === 0,
      "the end settles everything",
    );
    // Without a timer nothing could end what still waits.
    assert(seen.pending === 0 || seen.timers > 0, "something ends what waits");
  },
});
