import { fireEvent } from "@testing-library/dom";
import { afterEach, expect, test } from "vitest";

import { createTrace } from "src/createTrace.fixture";
import { getDevtoolsHost } from "src/getDevtoolsHost.fixture";
import { spyOnTrace } from "src/spyOnTrace.fixture";
import { embeddedStyles, styles } from "src/styles";
import { TraceDevtoolsPanel } from "src/TraceDevtoolsPanel";
import { PREFERENCES_KEY } from "src/utils/constants/preferences";

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

const nextMacrotask = () => new Promise((resolve) => setTimeout(resolve, 0));

const createContainer = () =>
  document.body.appendChild(document.createElement("div"));

const types = (root: Element) =>
  Array.from(root.querySelectorAll(".event-type"), (type) => type.textContent);

const NOTHING_LIVE = { diagnostics: 0, "diagnostics.events": 0, events: 0 };
const ALL_LIVE = { diagnostics: 1, "diagnostics.events": 1, events: 1 };

test("the panel fills its container with the inspector and none of the floating controls, and records only while mounted", async () => {
  const { trace } = createTrace();
  const spy = spyOnTrace(trace);
  const container = createContainer();
  const panel = new TraceDevtoolsPanel({ trace });

  expect(spy.live).toEqual(NOTHING_LIVE);

  panel.mount(container);

  const { host, root, view } = getDevtoolsHost(container);

  expect(Array.from(container.children)).toEqual([host]);
  expect(root.tagName).toBe("SECTION");
  expect(root.getAttribute("aria-label")).toBe("Trace devtools");
  expect(root.querySelector("style")?.textContent).toBe(
    `${styles}${embeddedStyles}`,
  );
  expect(
    view.queryByRole("button", { name: "Open Trace devtools" }),
  ).toBeNull();
  expect(view.queryByRole("button", { name: "Close devtools" })).toBeNull();
  expect(view.queryByRole("button", { name: /^Dock to/ })).toBeNull();
  expect(view.queryByRole("separator")).toBeNull();
  expect(spy.live).toEqual(ALL_LIVE);

  trace.start();
  await nextMacrotask();

  expect(root.querySelector(".status")?.textContent).toBe("started");
  expect(types(root)).toEqual(["destination ready", "trace started"]);

  panel.unmount();

  expect(container.childElementCount).toBe(0);
  expect(spy.live).toEqual(NOTHING_LIVE);
});

test("pausing, clearing and Show values work as in the floating inspector, and Show values is remembered under its key", async () => {
  const { trace } = createTrace();
  const spy = spyOnTrace(trace);
  const container = createContainer();
  const panel = new TraceDevtoolsPanel({ trace });

  panel.mount(container);

  const { root, view } = getDevtoolsHost(container);

  fireEvent.click(view.getByRole("button", { name: "Pause" }));
  trace.start();
  await nextMacrotask();

  expect(spy.live).toEqual({
    diagnostics: 1,
    "diagnostics.events": 0,
    events: 0,
  });
  expect(root.querySelector(".status")?.textContent).toBe("started");
  expect(types(root)).toEqual([]);

  fireEvent.click(view.getByRole("button", { name: "Resume" }));
  trace.track("App Opened");
  await nextMacrotask();

  expect(types(root)).toEqual([
    "event submitted",
    "App Opened",
    "event accepted",
  ]);

  fireEvent.click(view.getByRole("button", { name: "Clear" }));
  await nextMacrotask();

  expect(types(root)).toEqual([]);

  fireEvent.click(view.getByRole("checkbox", { name: "Show values" }));

  expect(view.getByRole("checkbox", { name: "Show values" })).toHaveProperty(
    "checked",
    true,
  );
  expect(localStorage.getItem(PREFERENCES_KEY)).toBe('{"showValues":true}');
  panel.unmount();
});

test("mounting into the same element applies a new theme in place, and without one the panel follows the system", () => {
  const { trace } = createTrace();
  const container = createContainer();
  const panel = new TraceDevtoolsPanel({ trace });

  panel.mount(container, { theme: "dark" });

  const { host, view } = getDevtoolsHost(container);

  expect(host.getAttribute("data-theme")).toBe("dark");

  fireEvent.input(view.getByRole("searchbox", { name: "Filter events" }), {
    target: { value: "started" },
  });
  panel.mount(container, { theme: "light" });

  expect(container.childElementCount).toBe(1);
  expect(getDevtoolsHost(container).host).toBe(host);
  expect(host.getAttribute("data-theme")).toBe("light");
  expect(
    getDevtoolsHost(container).view.getByRole("searchbox", {
      name: "Filter events",
    }),
  ).toHaveProperty("value", "started");

  panel.mount(container);

  expect(host.hasAttribute("data-theme")).toBe(false);
  panel.unmount();
});

test("mounting into another element moves the inspector there with what it recorded, and unmounting twice does nothing", async () => {
  const { trace } = createTrace();
  const spy = spyOnTrace(trace);
  const first = createContainer();
  const second = createContainer();
  const panel = new TraceDevtoolsPanel({ trace });

  panel.mount(first);

  const stale = getDevtoolsHost(first).root;

  trace.start();
  await nextMacrotask();
  panel.mount(second, { theme: "dark" });
  trace.track("App Opened");
  await nextMacrotask();

  const { host, root } = getDevtoolsHost(second);

  const recorded = [
    "event submitted",
    "App Opened",
    "event accepted",
    "destination ready",
    "trace started",
  ];

  expect(first.childElementCount).toBe(0);
  expect(types(stale)).toEqual(["destination ready", "trace started"]);
  expect(spy.live).toEqual(ALL_LIVE);
  expect(host.getAttribute("data-theme")).toBe("dark");
  expect(types(root)).toEqual(recorded);

  panel.unmount();
  panel.unmount();

  expect(second.childElementCount).toBe(0);
  expect(spy.live).toEqual(NOTHING_LIVE);

  panel.mount(first);

  expect(types(getDevtoolsHost(first).root)).toEqual(recorded);
  panel.unmount();
});
