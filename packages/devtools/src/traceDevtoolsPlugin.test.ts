import { TanStackDevtoolsCore } from "@tanstack/devtools";
import type { TanStackDevtoolsPlugin } from "@tanstack/devtools";
import { waitFor } from "@testing-library/dom";
import { createTrace } from "src/createTrace.fixture";
import { getDevtoolsHost } from "src/getDevtoolsHost.fixture";
import { setShellTheme } from "src/setShellTheme.fixture";
import { spyOnTrace } from "src/spyOnTrace.fixture";
import { traceDevtoolsPlugin } from "src/traceDevtoolsPlugin";
import { waitForPluginPane } from "src/waitForPluginPane.fixture";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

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

  await setShellTheme("light");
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

test("a plugin for another Trace replaces the inspector in the pane, and the old one stops recording", async () => {
  const first = createTrace();
  const second = createTrace();
  const firstSpy = spyOnTrace(first.trace);

  const shell = new TanStackDevtoolsCore({
    config: { defaultOpen: true, theme: "dark" },
    plugins: [
      { ...traceDevtoolsPlugin({ trace: first.trace }), defaultOpen: true },
    ],
  });

  shell.mount(document.body.appendChild(document.createElement("div")));

  const { pane, host } = await waitForPluginPane("trace");
  const next = traceDevtoolsPlugin({ trace: second.trace });
  const render = vi.spyOn(next, "render");

  shell.setConfig({ plugins: [{ ...next, defaultOpen: true }] });
  await waitFor(() =>
    expect(render).toHaveBeenCalledWith(pane, {
      theme: "dark",
      devtoolsOpen: true,
    }),
  );

  expect(
    Array.from(pane.querySelectorAll("div")).filter(
      (element) => element.shadowRoot !== null,
    ),
  ).toHaveLength(1);
  expect(host.isConnected).toBe(false);
  expect(firstSpy.live).toEqual({
    diagnostics: 0,
    "diagnostics.events": 0,
    events: 0,
  });
  shell.unmount();
});

test("a plugin created again for the same Trace keeps one inspector in the pane, with the rows it recorded", async () => {
  const { trace } = createTrace();
  const spy = spyOnTrace(trace);

  const shell = new TanStackDevtoolsCore({
    config: { defaultOpen: true, theme: "dark" },
    plugins: [{ ...traceDevtoolsPlugin({ trace }), defaultOpen: true }],
  });

  shell.mount(document.body.appendChild(document.createElement("div")));

  const { pane, host, root } = await waitForPluginPane("trace");

  trace.start();
  await nextMacrotask();

  const plugin = traceDevtoolsPlugin({ trace });
  const render = vi.spyOn(plugin, "render");

  shell.setConfig({ plugins: [{ ...plugin, defaultOpen: true }] });
  await waitFor(() =>
    expect(render).toHaveBeenCalledWith(pane, {
      theme: "dark",
      devtoolsOpen: true,
    }),
  );

  expect(
    Array.from(pane.querySelectorAll("div")).filter(
      (element) => element.shadowRoot !== null,
    ),
  ).toEqual([host]);
  expect(spy.live).toEqual({
    diagnostics: 1,
    "diagnostics.events": 1,
    events: 1,
  });
  expect(
    Array.from(
      root.querySelectorAll(".event-type"),
      (type) => type.textContent,
    ),
  ).toEqual(["destination ready", "trace started"]);
  shell.unmount();
});

test("a plugin created again for the same Trace with another maxEvents applies it", async () => {
  const { trace } = createTrace();
  const pane = document.body.appendChild(document.createElement("div"));

  traceDevtoolsPlugin({ trace }).render(pane, { theme: "light" });
  traceDevtoolsPlugin({ trace, maxEvents: 1 }).render(pane, { theme: "light" });
  trace.start();
  trace.track("App Opened");
  await new Promise((resolve) => setTimeout(resolve, 0));

  const root = pane.firstElementChild?.shadowRoot;

  expect(root?.querySelectorAll("details")).toHaveLength(1);
  traceDevtoolsPlugin({ trace }).destroy();
});
