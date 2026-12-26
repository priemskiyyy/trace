import { createTracking } from "src/createTracking";
import type { TallyEntry, TallySdk } from "src/tally";
import { afterEach, expect, test, vi } from "vitest";

/** The tally on a tablet that was used by `member` before the app was started. */
const createTally = ({
  member = null,
  till = () => Promise.resolve(3),
}: {
  member?: string | null;
  till?: () => Promise<number>;
} = {}) => {
  const counted: { member: string | null; entry: TallyEntry }[] = [];
  const state = { member, isPaused: true };

  const sdk: TallySdk = {
    setMember: (id) => {
      state.member = id;
    },
    currentMember: () => state.member,
    clear: () => {
      state.member = null;
      state.isPaused = true;
    },
    resume: () => {
      state.isPaused = false;
    },
    pause: () => {
      state.isPaused = true;
    },
    till,
    count: (entry) => {
      if (state.isPaused) {
        return false;
      }

      counted.push({ member: state.member, entry });

      return true;
    },
  };

  return { counted, state, sdk };
};

afterEach(() => {
  vi.useRealTimers();
});

const apple = { sku: "apple", price: 2 };

test("an entry has the id, the name, the time, the till and the properties of its event", async () => {
  const { counted, sdk } = createTally();
  const trace = createTracking({ sdk, member: "ada", isAllowed: true });
  const before = Date.now();
  const receipt = trace.track("Item Added", apple);

  await receipt.settled;

  expect(counted).toHaveLength(1);
  expect(counted[0]).toMatchObject({
    member: "ada",
    entry: { id: receipt.id, name: "Item Added", till: 3, details: apple },
  });
  expect(counted[0]?.entry.at).toBeGreaterThanOrEqual(before);
  expect(counted[0]?.entry.at).toBeLessThanOrEqual(Date.now());
});

test("a property that the tally has no place for is on the receipt, or got there as a text, and nothing else is", async () => {
  const { counted, sdk } = createTally();
  const trace = createTracking({ sdk, member: null, isAllowed: true });

  const wrapped = await trace.track("Item Added", {
    ...apple,
    gift: { text: "For Bob" },
  }).settled;

  const plain = await trace.track("Item Added", apple).settled;
  const [first, second] = counted;

  // `gift.text` as a detail of its own is as good as a loss.
  if (!JSON.stringify(first?.entry.details).includes("For Bob")) {
    expect(wrapped).toMatchObject({
      outcomes: {
        tally: {
          losses: [{ path: expect.stringMatching(/^properties\.gift/) }],
        },
      },
    });
  }

  expect(wrapped).toMatchObject({
    outcomes: { tally: { status: "submitted" } },
  });
  expect(first?.entry.details).toMatchObject(apple);
  expect(
    Object.values(first?.entry.details ?? {}).map((value) => typeof value),
  ).not.toContain("object");
  expect(second?.entry.details).toEqual(apple);
  expect(plain).toMatchObject({
    outcomes: { tally: { status: "submitted", losses: [] } },
  });
});

test("the receipt says that the tally did not take an entry", async () => {
  const { counted, sdk } = createTally();
  const trace = createTracking({ sdk, member: null, isAllowed: true });

  sdk.pause();

  const status = await trace.track("Item Added", apple).settled;

  expect(counted).toEqual([]);
  expect(status).toMatchObject({
    outcomes: { tally: { status: expect.stringMatching(/dropped|failed/) } },
  });
});

test("without permission the tally counts nothing, and with it both", async () => {
  const { counted, state, sdk } = createTally();
  const trace = createTracking({ sdk, member: "ada", isAllowed: false });

  await trace.track("Item Added", apple).settled;
  expect(counted).toEqual([]);
  expect(state.isPaused).toBe(true);

  trace.consent.set({ statistics: "granted" });
  await trace.track("Item Added", apple).settled;
  expect(counted.map(({ member }) => member)).toEqual(["ada"]);
  expect(state.isPaused).toBe(false);

  trace.consent.set({ statistics: "denied" });
  await trace.track("Item Added", apple).settled;
  expect(counted).toHaveLength(1);
  expect(state.isPaused).toBe(true);
});

test("after a sign-out the tally goes on, under nobody", async () => {
  const { counted, state, sdk } = createTally();
  const trace = createTracking({ sdk, member: "ada", isAllowed: true });

  await trace.track("Item Added", apple).settled;
  trace.user(null);
  await trace.track("Item Added", apple).settled;

  expect(counted.map(({ member }) => member)).toEqual(["ada", null]);
  expect(state.isPaused).toBe(false);
});

test("when the next customer signs in the tally goes on, under that one", async () => {
  const { counted, state, sdk } = createTally();
  const trace = createTracking({ sdk, member: "ada", isAllowed: true });

  await trace.track("Item Added", apple).settled;
  trace.user({ id: "bob" });
  await trace.track("Item Added", apple).settled;

  expect(counted.map(({ member }) => member)).toEqual(["ada", "bob"]);
  expect(state.isPaused).toBe(false);
});

test("a sign-out without permission does not start the tally", async () => {
  const { state, sdk } = createTally();
  const trace = createTracking({ sdk, member: "ada", isAllowed: true });

  await trace.track("Item Added", apple).settled;
  trace.consent.set({ statistics: "denied" });
  trace.user(null);
  await trace.track("Item Added", apple).settled;

  expect(state.isPaused).toBe(true);
});

test("after a restart without a sign-in nothing is counted under the customer of before", async () => {
  const { counted, state, sdk } = createTally({ member: "ada" });
  const trace = createTracking({ sdk, member: null, isAllowed: true });

  await trace.track("Item Added", apple).settled;

  expect(counted.map(({ member }) => member)).toEqual([null]);
  expect(state.member).toBeNull();
});

test("an item of one customer is not counted under the next, however late the till answers", async () => {
  vi.useFakeTimers();

  const wakeUps: ((till: number) => void)[] = [];

  const { counted, sdk } = createTally({
    till: () => new Promise((resolve) => wakeUps.push(resolve)),
  });

  const trace = createTracking({ sdk, member: "ada", isAllowed: true });

  trace.track("Item Added", { sku: "ada's", price: 1 });
  await vi.advanceTimersByTimeAsync(1_000);
  trace.user({ id: "bob" });
  await vi.advanceTimersByTimeAsync(59_000);

  for (const wakeUp of wakeUps) {
    wakeUp(3);
  }

  await vi.advanceTimersByTimeAsync(1_000);

  expect(
    counted.filter(
      ({ member, entry }) =>
        entry.details["sku"] === "ada's" && member !== "ada",
    ),
  ).toEqual([]);
});
