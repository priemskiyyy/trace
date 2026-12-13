import type { TraceDevtoolsPanel } from "src/TraceDevtoolsPanel";
import type { TraceDevtoolsPanelOptions } from "src/types/TraceDevtoolsPanelOptions";

type PluginPanel = Pick<TraceDevtoolsPanel, "mount" | "unmount">;

// TanStack Devtools hosts create an inline plugin again on every render or configuration change, so each Trace keeps one panel and its rows.
const panels = new WeakMap<object, PluginPanel>();

export const getPluginPanel = (
  options: TraceDevtoolsPanelOptions,
  Panel: new (options: TraceDevtoolsPanelOptions) => PluginPanel,
) => {
  const existing = panels.get(options.trace);

  if (existing !== undefined) {
    return existing;
  }

  const panel = new Panel(options);

  panels.set(options.trace, panel);

  return panel;
};
