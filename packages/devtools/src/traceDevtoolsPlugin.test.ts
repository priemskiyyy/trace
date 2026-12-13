import { TanStackDevtoolsCore } from "@tanstack/devtools";
import type { TanStackDevtoolsPlugin } from "@tanstack/devtools";
import { fireEvent, waitFor } from "@testing-library/dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { createTrace } from "src/createTrace.fixture";
import { getDevtoolsHost } from "src/getDevtoolsHost.fixture";
import { spyOnTrace } from "src/spyOnTrace.fixture";
import { traceDevtoolsPlugin } from "src/traceDevtoolsPlugin";
import { waitForPluginPane } from "src/waitForPluginPane.fixture";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  localStorage.clear();
});

const nextMacrotask = () => new Promise((resolve) => setTimeout(resolve, 0));

const findThemeSelect = () => {
  const select = Array.from(document.querySelectorAll("select")).find(
    (candidate) =>
      Array.from(candidate.options).some((option) => option.value === "light"),
  );

  if (select === undefined) {
    throw new Error("Expected the shell's theme select");
  }

  return select;
};

test("the plugin renders the inspector in a TanStack Devtools pane, restyles it in place when the shell's theme changes, and unmounts it with the pane", async () => {
  const { trace } = createTrace();
  const spy = spyOnTrace(trace);
  const plugin: TanStackDevtoolsPlugin = traceDevtoolsPlugin({ trace });

  const shell = new TanStackDevtoolsCore({
    config: { defaultOpen: true, theme: "dark" },
    plugins: [{ ...plugin, defaultOpen: true }],
  });

  shell.mount(document.body.appendChild(document.createElement("div")));

  const { pane, host, root } = await waitForPluginPane("trace");

  expect(plugin.id).toBe("trace");
  expect(plugin.name).toBe("Trace");
  expect(host.parentElement).toBe(pane);
  expect(host.getAttribute("data-theme")).toBe("dark");
  expect(root.getAttribute("aria-label")).toBe("Trace devtools");

  trace.start();
  await nextMacrotask();

  expect(
    Array.from(
      root.querySelectorAll(".event-type"),
      (type) => type.textContent,
    ),
  ).toEqual(["destination ready", "trace started"]);

  const settings = document.querySelector('button[aria-label="Settings"]');

  if (!(settings instanceof HTMLButtonElement)) {
    throw new Error("Expected the shell's Settings tab");
  }

  fireEvent.click(settings);
  fireEvent.change(await waitFor(findThemeSelect), {
    target: { value: "light" },
  });

  await waitFor(() => expect(host.getAttribute("data-theme")).toBe("light"));

  expect(getDevtoolsHost(pane).host).toBe(host);

  shell.unmount();

  expect(pane.contains(host)).toBe(false);
  expect(spy.live).toEqual({
    diagnostics: 0,
    "diagnostics.events": 0,
    events: 0,
  });
});
