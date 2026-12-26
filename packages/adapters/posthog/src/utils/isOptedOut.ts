import type { PostHogLike } from "src/types/PostHogLike";

type AskablePostHog = PostHogLike & { has_opted_out_capturing: () => boolean };

const isAskable = (sdk: PostHogLike): sdk is AskablePostHog =>
  "has_opted_out_capturing" in sdk &&
  typeof sdk.has_opted_out_capturing === "function";

/** What PostHog says about its opt-out, or `null` for a client that cannot say it. */
export const isOptedOut = (sdk: PostHogLike) =>
  isAskable(sdk) ? sdk.has_opted_out_capturing() : null;
