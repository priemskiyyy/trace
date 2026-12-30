import { event, Trace } from "@priemskiyyy/trace";
import { posthog } from "src/posthog";
import { CLIENTS, createRealPostHog } from "src/realPostHog.fixture";
import type { PostHogLike } from "src/types/PostHogLike";
import { describe, expect, test, vi } from "vitest";

const events = { "Checkout Started": event<{ value: number }>() };

const createTrace = (sdk: PostHogLike) =>
  new Trace({ events, destinations: { research: posthog({ sdk }) } });

describe.each(CLIENTS)("posthog-react-native $version", ({ name, version }) => {
  const isWaiting = version === "5.6.4";

  test("an event reaches PostHog's batch under the user and group Trace holds", async () => {
    const { sdk, batches } = createRealPostHog({ name });
    const trace = createTrace(sdk);

    trace.start();
    trace.user({ id: "ada", traits: { plan: "pro" } });
    trace.group("workspace", { id: "w_1" });
    await trace.track("Checkout Started", { value: 1 }).settled;
    await expect(trace.flush()).resolves.toMatchObject({
      destinations: { research: { status: "flushed" } },
    });

    expect(batches.flat().at(-1)).toMatchObject({
      event: "Checkout Started",
      distinct_id: "ada",
      properties: { value: 1, $groups: { workspace: "w_1" } },
    });
  });

  test.each([
    { choice: "opted out", defaultOptIn: true, isCaptured: false },
    { choice: "opted in", defaultOptIn: false, isCaptured: true },
  ])(
    "a client the application $choice itself stays so after a sign-out, which PostHog's reset forgets",
    async ({ defaultOptIn, isCaptured }) => {
      const { sdk, batches } = createRealPostHog({
        name,
        options: { defaultOptIn },
      });

      const trace = createTrace(sdk);

      trace.start();
      trace.user({ id: "ada" });
      await trace.track("Checkout Started", { value: 1 }).settled;
      await (isCaptured ? sdk.optIn() : sdk.optOut());
      trace.user(null);
      await trace.track("Checkout Started", { value: 2 }).settled;
      await trace.flush();

      expect(sdk.optedOut).toBe(!isCaptured);
      expect(
        batches
          .flat()
          .flatMap((sent) => [sent.properties["value"]])
          .includes(2),
      ).toBe(isCaptured);
    },
  );

  test("a flush answers failed when PostHog refuses what was queued, though the client itself had begun that upload", async () => {
    let refuse = () => {};

    const { sdk, batches, changeAppState } = createRealPostHog({
      name,
      answer: () =>
        new Promise((resolve) => {
          refuse = () => resolve(401);
        }),
    });

    const trace = createTrace(sdk);

    trace.start();
    await trace.track("Checkout Started", { value: 1 }).settled;

    // iOS says inactive before background, and the client uploads at each.
    changeAppState("inactive");
    await vi.waitFor(() => expect(batches).toHaveLength(1));

    const flushing = trace.flush({ timeout: 1_500 });

    await new Promise((resolve) => setTimeout(resolve, 5));
    refuse();

    await expect(flushing).resolves.toMatchObject({
      destinations: {
        research: { status: "failed", error: { code: "DELIVERY_FAILED" } },
      },
    });
    expect(batches).toHaveLength(1);

    // Nothing is left of it, so the next flush has nothing to fail for.
    await expect(trace.flush()).resolves.toMatchObject({
      destinations: { research: { status: "flushed" } },
    });
  });

  test("a flush answers flushed when PostHog accepts what was queued in an upload the client had begun", async () => {
    let accept = () => {};

    const { sdk, batches, changeAppState } = createRealPostHog({
      name,
      answer: () =>
        new Promise((resolve) => {
          accept = () => resolve(200);
        }),
    });

    const trace = createTrace(sdk);

    trace.start();
    await trace.track("Checkout Started", { value: 1 }).settled;
    changeAppState("inactive");
    await vi.waitFor(() => expect(batches).toHaveLength(1));

    const flushing = trace.flush({ timeout: 1_500 });

    await new Promise((resolve) => setTimeout(resolve, 5));
    accept();

    await expect(flushing).resolves.toMatchObject({
      destinations: { research: { status: "flushed" } },
    });
  });

  test.each([
    {
      ending: "a dead network, after which the rest is sent again",
      second: () => Promise.reject(new TypeError("Network request failed")),
      // Version 5 waits a while after a dead network, and says nothing of what it still holds.
      status: isWaiting ? "failed" : "flushed",
      kept: isWaiting ? [1, 2] : [1, 2, 3, 4, 5],
    },
    {
      ending: "a refusal",
      second: () => Promise.resolve(400),
      status: "failed",
      kept: [1, 2, 5],
    },
  ])(
    "a flush over an upload whose first batch was accepted and whose second met $ending answers $status",
    async ({ second, status, kept }) => {
      let accept = () => {};

      const answers = [
        () =>
          new Promise<number>((resolve) => {
            accept = () => resolve(200);
          }),
        second,
      ];

      const stored: unknown[] = [];

      const { sdk, batches } = createRealPostHog({
        name,
        answer: async () => {
          const batch = batches.at(-1) ?? [];

          const code = await (
            answers.shift() ?? (() => Promise.resolve(200))
          )();

          if (code === 200) {
            stored.push(...batch.map(({ properties }) => properties["value"]));
          }

          return code;
        },
        options: { flushAt: 2, maxBatchSize: 2, fetchRetryCount: 0 },
      });

      const trace = createTrace(sdk);

      trace.start();
      await sdk.ready();

      // At the second event the client begins an upload, and finds all five when it reads its queue.
      for (const value of [1, 2, 3, 4, 5]) {
        sdk.capture("Checkout Started", { value });
      }

      await vi.waitFor(() => expect(batches).toHaveLength(1));

      const flushing = trace.flush({ timeout: 1_500 });

      await new Promise((resolve) => setTimeout(resolve, 5));
      accept();

      await expect(flushing).resolves.toMatchObject({
        destinations: { research: { status } },
      });
      expect(stored).toEqual(kept);
    },
  );

  test("the real client names the user its storage kept from an earlier launch, never an anonymous one, and forgets them at a reset", async () => {
    const storage = new Map<string, string>();

    const before = posthog({
      sdk: createRealPostHog({ name, storage }).sdk,
    }).open();

    expect(await before.heldUser?.()).toBe(null);

    await before.identify?.({ user: { id: "zoe" } });

    expect(await before.heldUser?.()).toBe("zoe");

    const { sdk } = createRealPostHog({ name, storage });
    const session = posthog({ sdk }).open();

    expect(await session.heldUser?.()).toBe("zoe");

    await session.reset?.();

    expect(await session.heldUser?.()).toBe(null);
  });

  test("a flush answers failed while the network is dead, and flushed once the client sent what it kept", async () => {
    let isDead = true;

    const { sdk, batches } = createRealPostHog({
      name,
      answer: () =>
        isDead
          ? Promise.reject(new TypeError("Network request failed"))
          : Promise.resolve(200),
      options: { fetchRetryCount: 0 },
    });

    const trace = createTrace(sdk);

    trace.start();
    await trace.track("Checkout Started", { value: 1 }).settled;

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      await expect(trace.flush({ timeout: 1_500 })).resolves.toMatchObject({
        destinations: { research: { status: "failed" } },
      });
    }

    isDead = false;
    batches.length = 0;

    await vi.waitFor(
      async () => {
        expect(await trace.flush({ timeout: 1_500 })).toMatchObject({
          destinations: { research: { status: "flushed" } },
        });
      },
      { timeout: 10_000, interval: 250 },
    );

    expect(
      batches.flat().map(({ properties }) => properties["value"]),
    ).toStrictEqual([1]);
  }, 15_000);

  test("an event that PostHog drops from a batch it took is told by version 5 alone", async () => {
    const { sdk } = createRealPostHog({
      name,
      answer: () => Promise.resolve("dropped"),
    });

    const trace = createTrace(sdk);

    trace.start();
    await trace.track("Checkout Started", { value: 1 }).settled;

    await expect(trace.flush()).resolves.toMatchObject({
      destinations: {
        research: isWaiting
          ? { status: "failed", error: { code: "DELIVERY_FAILED" } }
          : { status: "flushed" },
      },
    });

    // Nothing is left of it, so the next flush has nothing to fail for.
    await expect(trace.flush()).resolves.toMatchObject({
      destinations: { research: { status: "flushed" } },
    });
  });
});
