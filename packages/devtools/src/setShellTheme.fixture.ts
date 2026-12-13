import { fireEvent, waitFor } from "@testing-library/dom";

import type { TraceDevtoolsTheme } from "src/types/TraceDevtoolsTheme";

// TanStack Devtools has no API for its theme once mounted, so a test changes it as a user does, in the Settings tab.
export const setShellTheme = async (theme: TraceDevtoolsTheme) => {
  const settings = document.querySelector('button[aria-label="Settings"]');

  if (!(settings instanceof HTMLButtonElement)) {
    throw new Error("Expected the shell's Settings tab");
  }

  fireEvent.click(settings);

  const select = await waitFor(() => {
    const found = document.querySelector('select:has(option[value="light"])');

    if (!(found instanceof HTMLSelectElement)) {
      throw new Error("Expected the shell's theme select");
    }

    return found;
  });

  fireEvent.change(select, { target: { value: theme } });
};
