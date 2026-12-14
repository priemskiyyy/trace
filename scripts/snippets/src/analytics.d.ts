import type { AnalyticsAdapter, Trace } from "@priemskiyyy/trace";
import type { PostHog } from "posthog-node";
import type { events } from "src/events";

/** The server's one PostHog client, shut down with the process. */
export declare const client: PostHog;
/** A started Trace for one request's visitor. */
export declare const createRequestTrace: (
  visitorId: string,
) => Trace<typeof events, { research: AnalyticsAdapter<PostHog> }>;
