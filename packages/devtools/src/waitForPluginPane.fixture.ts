import { waitFor } from "@testing-library/dom";

import { getDevtoolsHost } from "src/getDevtoolsHost.fixture";

// The shell loads its panes in a dynamic import, which takes longer than waitFor's default second on a cold transform.
export const waitForPluginPane = (pluginId: string) =>
  waitFor(
    () => {
      const pane = document.querySelector(
        `[data-testid="plugin-pane-${pluginId}"]`,
      );

      if (pane === null) {
        throw new Error(`Expected the ${pluginId} pane`);
      }

      return { pane, ...getDevtoolsHost(pane) };
    },
    { timeout: 5000 },
  );
