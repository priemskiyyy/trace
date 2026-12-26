import type { PluginPanel } from "src/types/internal/PluginPanel";
import type { TraceDevtoolsPanelOptions } from "src/types/TraceDevtoolsPanelOptions";
import { DEFAULT_MAX_EVENTS } from "src/utils/constants/defaults";

// TanStack Devtools hosts create an inline plugin again on every render or configuration change, so each Trace keeps one panel and its rows.
const panels = new WeakMap<object, PluginPanel>();

export const getPluginPanel = (
  options: TraceDevtoolsPanelOptions,
  Panel: new (options: TraceDevtoolsPanelOptions) => PluginPanel,
) => {
  const existing = panels.get(options.trace);

  if (existing !== undefined) {
    existing.setMaxEvents(options.maxEvents ?? DEFAULT_MAX_EVENTS);

    return existing;
  }

  const panel = new Panel(options);

  panels.set(options.trace, panel);

  return panel;
};
