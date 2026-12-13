import type { TraceDevtoolsOptions } from "src/types/TraceDevtoolsOptions";

/**
 * Options of `TraceDevtoolsPanel`: the Trace to inspect and how many events to
 * keep. There is no `initialIsOpen`, because the panel is open wherever it is mounted.
 *
 * @example
 * ```ts
 * const options: TraceDevtoolsPanelOptions = { trace, maxEvents: 500 };
 * ```
 */
export type TraceDevtoolsPanelOptions = Omit<
  TraceDevtoolsOptions,
  "initialIsOpen"
>;
