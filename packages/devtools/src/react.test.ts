import { TraceProvider } from "@priemskiyyy/trace-react";
import type { RegisteredTrace } from "@priemskiyyy/trace-react";
import { TanStackDevtools } from "@tanstack/react-devtools";
import type { TanStackDevtoolsReactPlugin } from "@tanstack/react-devtools";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { act, cleanup, render } from "@testing-library/react";
import { StrictMode, createElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { createTrace } from "src/createTrace.fixture";
import { getDevtoolsHost } from "src/getDevtoolsHost.fixture";
import {
  TraceDevtools,
  TraceDevtoolsPanel,
  traceDevtoolsPlugin,
} from "src/react";
import { setShellTheme } from "src/setShellTheme.fixture";
import { spyOnTrace } from "src/spyOnTrace.fixture";
import type { TraceDevtoolsPanelProps } from "src/types/TraceDevtoolsPanelProps";
import type { TraceDevtoolsProps } from "src/types/TraceDevtoolsProps";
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
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const NOTHING_LIVE = { diagnostics: 0, "diagnostics.events": 0, events: 0 };
const ALL_LIVE = { diagnostics: 1, "diagnostics.events": 1, events: 1 };

const nextMacrotask = () => new Promise((resolve) => setTimeout(resolve, 0));

const tree = (
  trace: RegisteredTrace,
  props: TraceDevtoolsProps = { initialIsOpen: true },
) =>
  createElement(
    StrictMode,
    null,
    createElement(
      TraceProvider,
      { trace },
      createElement(TraceDevtools, props),
    ),
  );

const inspector = (container: HTMLElement) => {
  const root = container.querySelector("[data-trace-devtools]")?.shadowRoot
    ?.firstElementChild;

  if (!(root instanceof HTMLElement)) {
    throw new Error("Expected the devtools root inside the shadow root");
  }

  return within(root);
};

test("Strict Mode mounts one inspector, and unmounting leaves no listener behind", () => {
  const { mock, trace } = createTrace();
  const spy = spyOnTrace(trace);
  const view = render(tree(trace));

  expect(view.container.querySelectorAll("[data-trace-devtools]")).toHaveLength(
    1,
  );
  expect(
    inspector(view.container).getByRole("complementary", {
      name: "Trace devtools",
    }).tagName,
  ).toBe("ASIDE");
  expect(spy.live).toEqual({
    diagnostics: 1,
    "diagnostics.events": 1,
    events: 1,
  });

  view.unmount();

  expect(spy.live).toEqual({
    diagnostics: 0,
    "diagnostics.events": 0,
    events: 0,
  });
  expect(mock.sessions).toEqual([]);
  expect(mock.tracks).toEqual([]);
});

test("a rerender keeps the mounted inspector, follows a replaced Trace and a new event limit", async () => {
  const first = createTrace();
  const second = createTrace();
  const firstSpy = spyOnTrace(first.trace);
  const secondSpy = spyOnTrace(second.trace);
  const view = render(tree(first.trace));

  const search = () =>
    inspector(view.container).getByRole("searchbox", {
      name: "Filter events",
    });

  fireEvent.input(search(), { target: { value: "started" } });
  first.trace.start();
  await nextMacrotask();

  const types = () =>
    Array.from(
      inspector(view.container)
        .getByLabelText("Event timeline")
        .querySelectorAll(".event-type"),
      (type) => type.textContent,
    );

  expect(types()).toEqual(["trace started"]);

  view.rerender(tree(second.trace, { initialIsOpen: true, maxEvents: 1 }));
  second.trace.start();
  await nextMacrotask();

  expect(search()).toHaveProperty("value", "started");
  expect(firstSpy.live).toEqual({
    diagnostics: 0,
    "diagnostics.events": 0,
    events: 0,
  });
  expect(secondSpy.live).toEqual({
    diagnostics: 1,
    "diagnostics.events": 1,
    events: 1,
  });

  fireEvent.input(search(), { target: { value: "" } });

  expect(types()).toEqual(["destination ready"]);
  view.unmount();
});

test("without props the inspector starts closed and keeps more than one event", async () => {
  const { trace } = createTrace();
  const view = render(tree(trace, {}));
  const root = inspector(view.container);

  fireEvent.click(root.getByRole("button", { name: "Open Trace devtools" }));
  trace.start();
  await nextMacrotask();

  expect(
    Array.from(
      root.getByLabelText("Event timeline").querySelectorAll(".event-type"),
      (type) => type.textContent,
    ),
  ).toEqual(["destination ready", "trace started"]);
  view.unmount();
});

const panelTree = (trace: RegisteredTrace, props: TraceDevtoolsPanelProps) =>
  createElement(
    StrictMode,
    null,
    createElement(
      TraceProvider,
      { trace },
      createElement(TraceDevtoolsPanel, props),
    ),
  );

const types = (root: Element) =>
  Array.from(root.querySelectorAll(".event-type"), (type) => type.textContent);

test("Strict Mode mounts one panel, a new theme restyles it in place, and unmounting removes it and every listener", () => {
  const { trace } = createTrace();
  const spy = spyOnTrace(trace);
  const view = render(panelTree(trace, { theme: "dark" }));
  const { host, root } = getDevtoolsHost(view.container);

  expect(
    Array.from(view.container.querySelectorAll("div")).filter(
      (element) => element.shadowRoot !== null,
    ),
  ).toEqual([host]);
  expect(host.getAttribute("data-theme")).toBe("dark");
  expect(root.getAttribute("aria-label")).toBe("Trace devtools");
  expect(spy.live).toEqual(ALL_LIVE);

  view.rerender(panelTree(trace, { theme: "light" }));

  expect(getDevtoolsHost(view.container).host).toBe(host);
  expect(host.getAttribute("data-theme")).toBe("light");

  view.unmount();

  expect(host.isConnected).toBe(false);
  expect(spy.live).toEqual(NOTHING_LIVE);
});

test("the panel follows a replaced Trace and a new event limit", async () => {
  const first = createTrace();
  const second = createTrace();
  const firstSpy = spyOnTrace(first.trace);
  const secondSpy = spyOnTrace(second.trace);
  const view = render(panelTree(first.trace, {}));

  view.rerender(panelTree(second.trace, { maxEvents: 1 }));
  second.trace.start();
  await nextMacrotask();

  expect(firstSpy.live).toEqual(NOTHING_LIVE);
  expect(secondSpy.live).toEqual(ALL_LIVE);
  expect(types(getDevtoolsHost(view.container).root)).toEqual([
    "destination ready",
  ]);
  view.unmount();
});

test("the plugin renders the panel in a TanStack Devtools pane, follows the shell's theme in place, and unmounts with the shell", async () => {
  const { trace } = createTrace();
  const spy = spyOnTrace(trace);
  const plugin: TanStackDevtoolsReactPlugin = traceDevtoolsPlugin({ trace });

  const view = render(
    createElement(TanStackDevtools, {
      config: { defaultOpen: true, theme: "dark" },
      plugins: [{ ...plugin, defaultOpen: true }],
    }),
  );

  const { pane, host, root } = await waitForPluginPane("trace");

  expect(plugin.id).toBe("trace");
  expect(host.getAttribute("data-theme")).toBe("dark");

  await act(async () => {
    trace.start();
    await nextMacrotask();
  });

  expect(types(root)).toEqual(["destination ready", "trace started"]);

  await setShellTheme("light");
  await waitFor(() => expect(host.getAttribute("data-theme")).toBe("light"));

  expect(getDevtoolsHost(pane).host).toBe(host);

  view.unmount();

  expect(host.isConnected).toBe(false);
  expect(spy.live).toEqual(NOTHING_LIVE);
});

test("a plugin created again on every render keeps its panel and the rows it recorded", async () => {
  const { trace } = createTrace();
  const spy = spyOnTrace(trace);

  const shell = (title: string) =>
    createElement(
      "main",
      { title },
      createElement(TanStackDevtools, {
        config: { defaultOpen: true },
        plugins: [{ ...traceDevtoolsPlugin({ trace }), defaultOpen: true }],
      }),
    );

  const view = render(shell("Inbox"));
  const { host } = await waitForPluginPane("trace");

  await act(async () => {
    trace.start();
    await nextMacrotask();
  });
  view.rerender(shell("Settings"));
  await act(nextMacrotask);

  const current = await waitForPluginPane("trace");

  expect(current.host).toBe(host);
  expect(spy.live).toEqual(ALL_LIVE);
  expect(types(current.root)).toEqual(["destination ready", "trace started"]);
  view.unmount();
});

test("a plugin for another Trace replaces the panel, and the old one stops recording", async () => {
  const first = createTrace();
  const second = createTrace();
  const firstSpy = spyOnTrace(first.trace);

  const shell = (trace: RegisteredTrace) =>
    createElement(TanStackDevtools, {
      config: { defaultOpen: true },
      plugins: [{ ...traceDevtoolsPlugin({ trace }), defaultOpen: true }],
    });

  const view = render(shell(first.trace));
  const { pane, host } = await waitForPluginPane("trace");

  view.rerender(shell(second.trace));
  await waitFor(() => {
    expect(host.isConnected).toBe(false);
    expect(
      Array.from(pane.querySelectorAll("div")).filter(
        (element) => element.shadowRoot !== null,
      ),
    ).toHaveLength(1);
  });

  expect(firstSpy.live).toEqual(NOTHING_LIVE);
  view.unmount();
});

test("closing the plugin's tab unmounts the panel, and reopening it mounts the panel again with what it recorded", async () => {
  const { trace } = createTrace();
  const spy = spyOnTrace(trace);

  render(
    createElement(TanStackDevtools, {
      config: { defaultOpen: true },
      plugins: [{ ...traceDevtoolsPlugin({ trace }), defaultOpen: true }],
    }),
  );

  const { host } = await waitForPluginPane("trace");
  const wrapper = host.parentElement;

  await act(async () => {
    trace.start();
    await nextMacrotask();
  });

  const close = document.querySelector('button[aria-label="Close Trace"]');

  if (!(close instanceof HTMLButtonElement)) {
    throw new Error("Expected the Trace tab's close button");
  }

  await act(async () => close.click());

  expect(wrapper?.contains(host)).toBe(false);
  expect(spy.live).toEqual(NOTHING_LIVE);

  const reopen = Array.from(document.querySelectorAll("button")).find(
    (button) => button.textContent === "Trace",
  );

  if (reopen === undefined) {
    throw new Error("Expected the button that reopens Trace");
  }

  await act(async () => reopen.click());

  const reopened = await waitForPluginPane("trace");

  expect(reopened.host).not.toBe(host);
  expect(spy.live).toEqual(ALL_LIVE);
  expect(types(reopened.root)).toEqual(["destination ready", "trace started"]);
});
