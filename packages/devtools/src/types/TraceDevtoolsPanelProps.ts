import type { TraceDevtoolsPanelOptions } from "src/types/TraceDevtoolsPanelOptions";
import type { TraceDevtoolsTheme } from "src/types/TraceDevtoolsTheme";

/**
 * Props of the React `TraceDevtoolsPanel`: the panel's options without
 * `trace`, which it reads from the provider, and the theme to draw it in.
 *
 * @example
 * ```ts
 * const props: TraceDevtoolsPanelProps = { maxEvents: 500, theme: "dark" };
 * ```
 */
export type TraceDevtoolsPanelProps = Omit<
  TraceDevtoolsPanelOptions,
  "trace"
> & {
  /** Draws the panel light or dark. Without it, the panel follows the system. */
  theme?: TraceDevtoolsTheme;
};
