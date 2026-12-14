import type { AnalyticsAdapter, Trace } from "@priemskiyyy/trace";
import type { events } from "src/events";

/** A Trace over the destinations a test passes. */
export declare const createTrace: (
  destinations: Record<string, AnalyticsAdapter>,
) => Trace<typeof events, Record<string, AnalyticsAdapter>>;
