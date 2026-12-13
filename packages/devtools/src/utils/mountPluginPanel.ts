import type { PluginPanel } from "src/types/internal/PluginPanel";
import type { TraceDevtoolsTheme } from "src/types/TraceDevtoolsTheme";

// TanStack Devtools renders a plugin for another Trace into the same pane without destroying the previous plugin.
const mountedPanels = new WeakMap<HTMLElement, PluginPanel>();

export const mountPluginPanel = (
  container: HTMLElement,
  panel: PluginPanel,
  theme: TraceDevtoolsTheme,
) => {
  const mounted = mountedPanels.get(container);

  if (mounted !== undefined && mounted !== panel) {
    mounted.unmount();
  }

  mountedPanels.set(container, panel);
  panel.mount(container, { theme });
};
