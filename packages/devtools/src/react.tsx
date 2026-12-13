import {
  TraceDevtools as Devtools,
  TraceDevtoolsPanel as DevtoolsPanel,
} from "@priemskiyyy/trace-devtools";
import { useTrace } from "@priemskiyyy/trace-react";
import { createElement, useCallback, useEffect, useState } from "react";

import type { TraceDevtoolsPanelOptions } from "src/types/TraceDevtoolsPanelOptions";
import type { TraceDevtoolsPanelProps } from "src/types/TraceDevtoolsPanelProps";
import type { TraceDevtoolsProps } from "src/types/TraceDevtoolsProps";
import type { TraceDevtoolsTheme } from "src/types/TraceDevtoolsTheme";
import { DEFAULT_MAX_EVENTS } from "src/utils/constants/defaults";

export type { TraceDevtoolsPanelProps } from "src/types/TraceDevtoolsPanelProps";
export type { TraceDevtoolsProps } from "src/types/TraceDevtoolsProps";

/**
 * Mounts the inspector for the nearest `TraceProvider` and follows its Trace.
 * It renders an empty host element on the server and removes the inspector
 * when it unmounts.
 *
 * @example
 * ```tsx
 * <TraceProvider trace={trace}>
 *   <Application />
 *   {import.meta.env.DEV ? <TraceDevtools /> : null}
 * </TraceProvider>
 * ```
 */
export const TraceDevtools = ({
  initialIsOpen = false,
  maxEvents = DEFAULT_MAX_EVENTS,
}: TraceDevtoolsProps) => {
  const trace = useTrace();

  const [devtools] = useState(
    () => new Devtools({ trace, initialIsOpen, maxEvents }),
  );

  useEffect(() => {
    devtools.setTrace(trace);
  }, [devtools, trace]);

  useEffect(() => {
    devtools.setMaxEvents(maxEvents);
  }, [devtools, maxEvents]);

  // Stable, so a rerender keeps the mounted inspector. React 19 calls the returned cleanup, never this with null.
  const handleHostRef = useCallback(
    (element: HTMLDivElement) => {
      devtools.mount(element);

      return devtools.unmount;
    },
    [devtools],
  );

  return createElement("div", {
    ref: handleHostRef,
    "data-trace-devtools": "",
  });
};

type PanelHostProps = {
  panel: DevtoolsPanel;
  theme: TraceDevtoolsTheme | undefined;
};

const PanelHost = ({ panel, theme }: PanelHostProps) => {
  const [element, setElement] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (element === null) {
      return;
    }

    panel.mount(element, { theme });
  }, [panel, element, theme]);

  useEffect(() => panel.unmount, [panel]);

  return createElement("div", {
    ref: setElement,
    "data-trace-devtools": "",
    style: { height: "100%" },
  });
};

/**
 * Renders the inspector for the nearest `TraceProvider` into an element that
 * fills its parent, without the launcher, close button, dock or resize handle.
 * It renders an empty host element on the server.
 *
 * @example
 * ```tsx
 * <TraceProvider trace={trace}>
 *   <section style={{ height: 480 }}>
 *     <TraceDevtoolsPanel theme="dark" />
 *   </section>
 * </TraceProvider>
 * ```
 */
export const TraceDevtoolsPanel = ({
  maxEvents = DEFAULT_MAX_EVENTS,
  theme,
}: TraceDevtoolsPanelProps) => {
  const trace = useTrace();
  const [panel] = useState(() => new DevtoolsPanel({ trace, maxEvents }));

  useEffect(() => {
    panel.setTrace(trace);
  }, [panel, trace]);

  useEffect(() => {
    panel.setMaxEvents(maxEvents);
  }, [panel, maxEvents]);

  return createElement(PanelHost, { panel, theme });
};

/**
 * A plugin for `@tanstack/react-devtools` that renders the inspector in its
 * own pane and follows the shell's theme. It takes the Trace itself, because
 * the shell is usually rendered outside the `TraceProvider`.
 *
 * @example
 * ```tsx
 * <TanStackDevtools plugins={[traceDevtoolsPlugin({ trace })]} />
 * ```
 */
export const traceDevtoolsPlugin = (options: TraceDevtoolsPanelOptions) => {
  // One instance for the plugin's lifetime: the shell keeps a closed tab's portal, so only destroy() can unmount it.
  const panel = new DevtoolsPanel(options);

  return {
    id: "trace",
    name: "Trace",
    render: (_element: HTMLElement, { theme }: { theme: TraceDevtoolsTheme }) =>
      createElement(PanelHost, { panel, theme }),
    destroy: () => {
      panel.unmount();
    },
  };
};
