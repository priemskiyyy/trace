import type { AnalyticsAdapter } from "@priemskiyyy/trace";

/** The SDK of the adapter the write-adapter skill builds. */
export type PulseLike = {
  isLoaded: () => boolean;
  capture: (
    name: string,
    properties: Record<string, unknown>,
    options: { uuid: string; timestamp: number },
  ) => boolean;
  identify: (id: string) => void;
  setUserProperties: (set: Record<string, unknown>, unset: string[]) => void;
  reset: () => void;
  optOut: () => void;
  optIn: () => void;
};
export declare const pulse: (options: {
  sdk: PulseLike;
}) => AnalyticsAdapter<PulseLike>;
