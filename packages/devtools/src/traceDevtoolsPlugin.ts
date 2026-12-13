import { TraceDevtoolsPanel } from "src/TraceDevtoolsPanel";
import type { TraceDevtoolsPanelOptions } from "src/types/TraceDevtoolsPanelOptions";
import type { TraceDevtoolsTheme } from "src/types/TraceDevtoolsTheme";
import { getPluginPanel } from "src/utils/getPluginPanel";
import { mountPluginPanel } from "src/utils/mountPluginPanel";

/**
 * A TanStack Devtools plugin that renders the inspector in its own pane and
 * follows the shell's theme. Closing the pane unmounts the inspector.
 *
 * @example
 * ```ts
 * new TanStackDevtoolsCore({ plugins: [traceDevtoolsPlugin({ trace })] }).mount(document.body);
 * ```
 */
export const traceDevtoolsPlugin = (options: TraceDevtoolsPanelOptions) => {
  const panel = getPluginPanel(options, TraceDevtoolsPanel);

  return {
    id: "trace",
    name: "Trace",
    render: (
      element: HTMLElement,
      { theme }: { theme: TraceDevtoolsTheme },
    ) => {
      mountPluginPanel(element, panel, theme);
    },
    destroy: () => {
      panel.unmount();
    },
  };
};
