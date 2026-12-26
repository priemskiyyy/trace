import type { TraceDevtoolsPanel } from "src/TraceDevtoolsPanel";

export type PluginPanel = Pick<
  TraceDevtoolsPanel,
  "mount" | "unmount" | "setMaxEvents"
>;
