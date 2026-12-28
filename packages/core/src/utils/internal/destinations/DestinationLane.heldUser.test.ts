import { createMockAdapter } from "src/mock/createMockAdapter";
import type { AnalyticsAdapter } from "src/types/AnalyticsAdapter";
import type { AnalyticsSession } from "src/types/AnalyticsSession";
import type { DestinationOutcome } from "src/types/DestinationOutcome";
import type { IdentityTarget } from "src/types/internal/IdentityTarget";
import { createDeferred } from "src/utils/common/createDeferred";
import { createLane } from "src/utils/internal/destinations/createLane.fixture";
import { TraceError } from "src/utils/TraceError";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
});

const nextMacrotask = () => new Promise((resolve) => setTimeout(resolve, 0));

const ANONYMOUS: IdentityTarget = {
  generation: 0,
  user: null,
  traits: {},
  groups: {},
};

const ADA: IdentityTarget = {
  ...ANONYMOUS,
  generation: 1,
  user: { id: "ada" },
};

const BOB: IdentityTarget = {
  ...ANONYMOUS,
  generation: 2,
  user: { id: "bob" },
};

const SIGNED_OUT: IdentityTarget = { ...ANONYMOUS, generation: 2 };

const SUBMITTED: DestinationOutcome = {
  status: "submitted",
  evidence: "sdk-call-returned",
  event: null,
  losses: [],
};

const hold = (
  heldUser: AnalyticsSession["heldUser"],
  session: Partial<AnalyticsSession> = {},
): AnalyticsAdapter => {
  const { adapter } = createMockAdapter();

  return {
    name: adapter.name,
    open: () => ({
      ...adapter.open(),
      ...session,
      ...(heldUser === undefined ? {} : { heldUser }),
    }),
  };
};

test("a user the SDK still holds is reset before somebody else is identified", () => {
  const { lane, log, enqueue } = createLane({
    adapter: hold(() => "zoe"),
    heldUser: "reset",
    identity: ADA,
  });

  enqueue("ada-event");
  lane.start();

  expect(log).toEqual([
    "open",
    "heldUser",
    "reset",
    "identify ada",
    "track ada-event",
  ]);
});

test.each<{
  label: string;
  adapter: AnalyticsAdapter;
  heldUser: "keep" | "reset";
  asked: string[];
}>([
  {
    label: "the SDK holds the same user",
    adapter: hold(() => "ada"),
    heldUser: "reset",
    asked: ["heldUser"],
  },
  {
    label: "the SDK holds nobody",
    adapter: hold(() => null),
    heldUser: "reset",
    asked: ["heldUser"],
  },
  {
    label: "the SDK answers a blank id",
    adapter: hold(() => " "),
    heldUser: "reset",
    asked: ["heldUser"],
  },
  {
    label: "the adapter cannot tell whom the SDK holds",
    adapter: hold(undefined),
    heldUser: "reset",
    asked: [],
  },
  {
    label: "Trace was not told to",
    adapter: hold(() => "zoe"),
    heldUser: "keep",
    asked: [],
  },
])("nothing is reset when $label", ({ adapter, heldUser, asked }) => {
  const { lane, log, records, enqueue } = createLane({
    adapter,
    heldUser,
    identity: ADA,
  });

  enqueue("ada-event");
  lane.start();

  expect(log).toEqual(["open", ...asked, "identify ada", "track ada-event"]);
  expect(records.map(({ type }) => type)).not.toContain("identity step failed");
});

test("a session that cannot reset is not asked whom it holds", () => {
  const { lane, log } = createLane({
    adapter: {
      name: "product",
      open: () => ({
        native: null,
        track: () => ({ status: "submitted", evidence: "sdk-call-returned" }),
        identify: () => {},
        heldUser: () => "zoe",
      }),
    },
    heldUser: "reset",
    identity: ADA,
  });

  lane.start();

  expect(log).toEqual(["open", "identify ada"]);
});

test("nobody is asked for while nobody is signed in, and the SDK keeps whom it holds until somebody else signs in", () => {
  const { lane, log, enqueue, setIdentity } = createLane({
    adapter: hold(() => "zoe"),
    heldUser: "reset",
  });

  lane.start();
  enqueue("anonymous");

  expect(log).toEqual(["open", "track anonymous"]);

  setIdentity(ADA);
  lane.identityChanged();

  expect(log.slice(2)).toEqual(["heldUser", "reset", "identify ada"]);
});

test("the SDK is asked once, because later Trace knows whom it identified", () => {
  const { lane, log, setIdentity } = createLane({
    adapter: hold(() => "ada"),
    heldUser: "reset",
    identity: ADA,
  });

  lane.start();
  setIdentity(SIGNED_OUT);
  lane.identityChanged();
  setIdentity({ ...ADA, generation: 3 });
  lane.identityChanged();

  expect(log).toEqual([
    "open",
    "heldUser",
    "identify ada",
    "reset",
    "identify ada",
  ]);
});

test("events that waited since before the sign-in go out after the reset, so none is filed under the user of the earlier launch", () => {
  const { lane, log, enqueue, setIdentity } = createLane({
    adapter: hold(() => "zoe"),
    heldUser: "reset",
  });

  enqueue("anonymous", ANONYMOUS);
  setIdentity(ADA);
  enqueue("ada-event", ADA);
  lane.start();

  expect(log).toEqual([
    "open",
    "heldUser",
    "reset",
    "track anonymous",
    "identify ada",
    "track ada-event",
  ]);
});

test("a switch before the destination opened resets once, whoever the SDK holds", () => {
  const { lane, log, setIdentity } = createLane({
    adapter: hold(() => "zoe"),
    heldUser: "reset",
  });

  setIdentity(ADA);
  lane.identityChanged();
  setIdentity(BOB);
  lane.identityChanged();
  lane.start();

  expect(log).toEqual(["open", "heldUser", "reset", "identify bob"]);
});

test("a destination without consent is not asked, and answers after its collection is on again", () => {
  const { lane, log, setConsent } = createLane({
    adapter: hold(() => "zoe"),
    heldUser: "reset",
    gated: true,
    consent: false,
    identity: ADA,
  });

  lane.start();

  expect(log).toEqual(["open", "collection false"]);

  setConsent(true);

  expect(log.slice(2)).toEqual([
    "collection true",
    "heldUser",
    "reset",
    "identify ada",
  ]);
});

test("the SDK is asked only once a slow collection switch has answered", async () => {
  const switched = createDeferred<void>();

  const { lane, log } = createLane({
    adapter: hold(() => "zoe", { collection: () => switched.promise }),
    heldUser: "reset",
    gated: true,
    identity: ADA,
  });

  lane.start();
  await nextMacrotask();

  expect(log).toEqual(["open", "collection true"]);

  switched.resolve();
  await nextMacrotask();

  expect(log.slice(2)).toEqual(["heldUser", "reset", "identify ada"]);
});

test.each([
  {
    label: "throws",
    heldUser: () => {
      throw new Error("no storage");
    },
  },
  {
    label: "throws UNSUPPORTED",
    heldUser: () => {
      throw new TraceError({ code: "UNSUPPORTED", message: "It cannot tell." });
    },
  },
  {
    label: "rejects",
    heldUser: () => Promise.reject(new Error("no storage")),
  },
])(
  "an SDK that $label when asked is taken to hold nobody, and a diagnostic says so",
  async ({ heldUser }) => {
    const { log, records, lane, enqueue, landed } = createLane({
      adapter: hold(heldUser),
      heldUser: "reset",
      identity: ADA,
    });

    enqueue("ada-event");
    lane.start();

    expect(await landed("ada-event")).toEqual(SUBMITTED);
    expect(log).toEqual([
      "open",
      "heldUser",
      "identify ada",
      "track ada-event",
    ]);
    expect(records.filter(({ source }) => source === "identity")).toEqual([
      {
        source: "identity",
        type: "identity step failed",
        destination: "product",
        event: "ada-event",
        context: { step: "heldUser", reason: "error" },
      },
    ]);
  },
);

test("an SDK that does not answer in time is taken to hold nobody, and its late answer changes nothing", async () => {
  vi.useFakeTimers();

  const answer = createDeferred<string | null>();

  const { log, records, lane, enqueue, landed } = createLane({
    adapter: hold(() => answer.promise),
    heldUser: "reset",
    timeout: 1_000,
    identity: ADA,
  });

  lane.start();
  await vi.advanceTimersByTimeAsync(999);

  expect(log).toEqual(["open", "heldUser"]);

  await vi.advanceTimersByTimeAsync(1);

  expect(log.slice(2)).toEqual(["identify ada"]);
  expect(records.at(-1)).toEqual({
    source: "identity",
    type: "identity step failed",
    destination: "product",
    event: null,
    context: { step: "heldUser", reason: "timeout" },
  });

  answer.resolve("zoe");
  enqueue("ada-event");

  expect(await landed("ada-event")).toEqual(SUBMITTED);
  expect(log.slice(3)).toEqual(["track ada-event"]);
});

test("a slow answer holds the events back, and they go out after the reset it leads to", async () => {
  const answer = createDeferred<string | null>();

  const { lane, log, enqueue, landed } = createLane({
    adapter: hold(() => answer.promise),
    heldUser: "reset",
    identity: ADA,
  });

  lane.start();
  enqueue("first");
  enqueue("second");
  await nextMacrotask();

  expect(log).toEqual(["open", "heldUser"]);
  expect(lane.buffered()).toBe(2);

  answer.resolve("zoe");
  await landed("second");

  expect(log.slice(2)).toEqual([
    "reset",
    "identify ada",
    "track first",
    "track second",
  ]);
});

test("traits that change while the SDK is asked come after the event that was tracked before them", async () => {
  const answer = createDeferred<string | null>();

  const { lane, log, enqueue, setIdentity, landed } = createLane({
    adapter: hold(() => answer.promise),
    heldUser: "reset",
    identity: ADA,
  });

  lane.start();
  enqueue("before");
  setIdentity({ ...ADA, traits: { plan: "pro" } });
  lane.identityChanged();
  answer.resolve(null);
  await landed("before");
  await nextMacrotask();

  expect(log).toEqual([
    "open",
    "heldUser",
    "identify ada",
    "track before",
    "traits",
  ]);
});

test("a user who signs out while the SDK is asked is never identified, and the event that waited is dropped", async () => {
  const answer = createDeferred<string | null>();

  const { lane, log, enqueue, setIdentity, landed } = createLane({
    adapter: hold(() => answer.promise),
    heldUser: "reset",
  });

  setIdentity(ADA);
  enqueue("ada-event");
  lane.start();
  setIdentity(SIGNED_OUT);
  lane.dropBefore(2)();
  lane.identityChanged();
  answer.resolve("zoe");

  expect(await landed("ada-event")).toEqual({
    status: "dropped",
    reason: "identity-changed",
  });
  await nextMacrotask();

  expect(log).toEqual(["open", "heldUser", "reset"]);
});

test("a switch while the SDK is asked resets once and identifies the later user, whoever the SDK named", async () => {
  const answer = createDeferred<string | null>();

  const { lane, log, setIdentity } = createLane({
    adapter: hold(() => answer.promise),
    heldUser: "reset",
  });

  lane.start();
  setIdentity(ADA);
  lane.identityChanged();
  setIdentity(BOB);
  lane.dropBefore(2)();
  lane.identityChanged();
  answer.resolve("zoe");
  await nextMacrotask();

  expect(log).toEqual(["open", "heldUser", "reset", "identify bob"]);
});

test("consent taken back while the SDK is asked calls nothing more, and the next grant acts on the answer without asking again", async () => {
  const answer = createDeferred<string | null>();

  const { lane, log, enqueue, setConsent, landed } = createLane({
    adapter: hold(() => answer.promise),
    heldUser: "reset",
    identity: ADA,
  });

  enqueue("ada-event");
  lane.start();
  setConsent(false);
  answer.resolve("zoe");

  expect(await landed("ada-event")).toEqual({
    status: "dropped",
    reason: "consent",
  });
  await nextMacrotask();

  expect(log).toEqual(["open", "heldUser"]);

  setConsent(true);
  await nextMacrotask();

  expect(log.slice(2)).toEqual(["reset", "identify ada"]);
});

test("consent taken back while an SDK without a stranger is asked leaves nothing to reset at the next grant", async () => {
  const answer = createDeferred<string | null>();

  const { lane, log, setConsent } = createLane({
    adapter: hold(() => answer.promise),
    heldUser: "reset",
    identity: ADA,
  });

  lane.start();
  setConsent(false);
  answer.resolve(null);
  await nextMacrotask();
  setConsent(true);
  await nextMacrotask();

  expect(log).toEqual(["open", "heldUser", "identify ada"]);
});

test("consent taken back and granted again while an SDK without a stranger is asked costs the event that waited, and no reset", async () => {
  const answer = createDeferred<string | null>();

  const { lane, log, enqueue, setConsent, landed } = createLane({
    adapter: hold(() => answer.promise),
    heldUser: "reset",
    identity: ADA,
  });

  enqueue("ada-event");
  lane.start();
  setConsent(false);
  setConsent(true);
  answer.resolve("ada");

  expect(await landed("ada-event")).toEqual({
    status: "dropped",
    reason: "consent",
  });
  await nextMacrotask();

  expect(log).toEqual(["open", "heldUser", "identify ada"]);
});

test("a destination disposed while its SDK is asked calls nothing more", async () => {
  const answer = createDeferred<string | null>();

  const { lane, log, enqueue, outcomes } = createLane({
    adapter: hold(() => answer.promise),
    heldUser: "reset",
    identity: ADA,
  });

  enqueue("ada-event");
  lane.start();
  lane.dispose();
  answer.resolve("zoe");
  await nextMacrotask();

  expect(log).toEqual(["open", "heldUser", "dispose"]);
  expect(outcomes.get("ada-event")).toEqual([
    { status: "dropped", reason: "disposed" },
  ]);
});

test("a reset of the held user that fails skips the event, and the next plan starts with the reset again, without asking", () => {
  let failures = 1;

  const { lane, log, enqueue, outcomes } = createLane({
    adapter: hold(() => "zoe", {
      reset: () => {
        failures -= 1;

        if (failures === 0) {
          throw new Error("offline");
        }
      },
    }),
    heldUser: "reset",
    identity: ADA,
  });

  enqueue("first");
  lane.start();
  enqueue("second");

  expect(outcomes.get("first")).toEqual([
    { status: "skipped", reason: "identity-failed" },
  ]);
  expect(outcomes.get("second")).toEqual([SUBMITTED]);
  expect(log).toEqual([
    "open",
    "heldUser",
    "reset",
    "reset",
    "identify ada",
    "track second",
  ]);
});

test("a flush waits for the answer and for the update it leads to", async () => {
  const answer = createDeferred<string | null>();

  const { lane, log } = createLane({
    adapter: hold(() => answer.promise, {
      flush: () => ({ status: "flushed" }),
    }),
    heldUser: "reset",
    identity: ADA,
  });

  lane.start();

  const flushed = lane.flush({ timeout: 1_000 });

  await nextMacrotask();

  expect(log).toEqual(["open", "heldUser"]);

  answer.resolve("zoe");

  expect(await flushed).toEqual({ status: "flushed" });
  expect(log.slice(2)).toEqual(["reset", "identify ada", "flush"]);
});

test("the SDK is asked inside of a provider call, so an event tracked there is reentrant", () => {
  const { lane, log, depths } = createLane({
    adapter: hold(() => "zoe"),
    heldUser: "reset",
    identity: ADA,
  });

  lane.start();

  expect(depths[log.indexOf("heldUser")]).toBe(1);
});
