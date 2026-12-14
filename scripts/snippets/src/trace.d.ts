import type * as Amplitude from "@amplitude/analytics-browser";
import type { AnalyticsAdapter, Trace, TraceSchema } from "@priemskiyyy/trace";
import type { ConsoleWriter } from "@priemskiyyy/trace-console";
import type { HttpAdapterOptions } from "@priemskiyyy/trace-http";
import type { PostHog } from "posthog-js";
import type { events } from "src/events";

/** The application's Trace, with the destinations the skills route to. */
export declare const trace: Trace<
  typeof events,
  {
    research: AnalyticsAdapter<PostHog>;
    product: AnalyticsAdapter<typeof Amplitude>;
    backend: AnalyticsAdapter<HttpAdapterOptions["request"]>;
    console: AnalyticsAdapter<ConsoleWriter>;
  },
  TraceSchema,
  "analytics" | "advertising"
>;
