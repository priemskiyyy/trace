import { createMockAdapter } from "src/mock/createMockAdapter";
import { testAnalyticsAdapter } from "src/testing/testAnalyticsAdapter";
import type { AnalyticsAdapter } from "src/types/AnalyticsAdapter";

testAnalyticsAdapter({
  name: "full mock",
  createAdapter: () => createMockAdapter().adapter,
});

testAnalyticsAdapter({
  name: "minimal mock",
  createAdapter: () =>
    createMockAdapter({ identity: false, collection: false, flush: false })
      .adapter,
});

testAnalyticsAdapter({
  name: "mock that says whom it holds",
  createAdapter: (): AnalyticsAdapter => {
    const { adapter, sessions } = createMockAdapter();

    return {
      name: adapter.name,
      open: () => ({
        ...adapter.open(),
        heldUser: async () => {
          const last = sessions.at(-1)?.identity.at(-1);

          return last?.kind === "identify" ? last.user.id : null;
        },
      }),
    };
  },
});
