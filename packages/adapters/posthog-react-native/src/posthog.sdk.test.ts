import { event, Trace } from "@priemskiyyy/trace";
import { posthog } from "src/posthog";
import { createRealPostHog } from "src/realPostHog.fixture";
import type { PostHogLike } from "src/types/PostHogLike";
import { expect, test } from "vitest";

const events = { "Checkout Started": event<{ value: number }>() };

const createTrace = (sdk: PostHogLike) =>
  new Trace({ events, destinations: { research: posthog({ sdk }) } });

test("an event reaches PostHog's batch under the user and group Trace holds", async () => {
  const { sdk, batches } = createRealPostHog();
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
    const { sdk, batches } = createRealPostHog({ options: { defaultOptIn } });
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
