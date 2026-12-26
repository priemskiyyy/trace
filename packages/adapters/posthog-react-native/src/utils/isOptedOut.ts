import type { PostHogLike } from "src/types/PostHogLike";

/** What PostHog says about its opt-out, or `null` for a client that cannot say it. */
export const isOptedOut = (sdk: PostHogLike) =>
  "optedOut" in sdk && typeof sdk.optedOut === "boolean" ? sdk.optedOut : null;
