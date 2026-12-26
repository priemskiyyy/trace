import { event, Trace } from "@priemskiyyy/trace";
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { fireEvent, within } from "@testing-library/dom";
import { TraceDevtools } from "src/TraceDevtools";
import type { TraceDevtoolsOptions } from "src/types/TraceDevtoolsOptions";
import { afterEach, expect, test } from "vitest";

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

const nextMacrotask = () => new Promise((resolve) => setTimeout(resolve, 0));

const mountDevtools = (options: TraceDevtoolsOptions) => {
  const host = document.body.appendChild(document.createElement("div"));
  const devtools = new TraceDevtools(options);

  devtools.mount(host);

  const view = () => {
    const root = host.shadowRoot?.firstElementChild;

    if (!(root instanceof HTMLElement)) {
      throw new Error("Expected the devtools root inside the shadow root");
    }

    return within(root);
  };

  const launcherDot = () =>
    view()
      .getByRole("button", { name: "Open Trace devtools" })
      .querySelector(".dot")
      ?.getAttribute("data-state");

  return { host, devtools, view, launcherDot };
};

const createFailing = () => {
  const state = { isDown: true };

  const mock = createMockAdapter({
    name: "mocked",
    onTrack: () => {
      if (state.isDown) {
        throw new Error("the provider is down");
      }

      return { status: "submitted", evidence: "sdk-call-returned" };
    },
  });

  const trace = new Trace({
    events: { "App Opened": event() },
    destinations: { primary: mock.adapter },
  });

  return { state, trace };
};

test("an error already looked at does not light the launcher again when the inspector is mounted again", async () => {
  const { trace } = createFailing();

  const { devtools, host, view, launcherDot } = mountDevtools({
    trace,
    initialIsOpen: true,
  });

  trace.start();
  trace.track("App Opened");
  await nextMacrotask();
  fireEvent.click(view().getByRole("button", { name: "Close devtools" }));

  expect(launcherDot()).toBe("started");

  devtools.unmount();
  devtools.mount(host);
  await nextMacrotask();

  expect(launcherDot()).toBe("started");
  devtools.unmount();
});

test("an error that arrived while the panel was closed keeps the launcher red until the panel is opened, however many rows follow it", async () => {
  const { state, trace } = createFailing();
  const { devtools, launcherDot } = mountDevtools({ trace });

  trace.start();
  trace.track("App Opened");
  await nextMacrotask();

  expect(launcherDot()).toBe("error");

  state.isDown = false;

  // Three rows each: the acceptance, the event and its outcome. The default limit is 200 rows.
  for (let count = 0; count < 67; count += 1) {
    trace.track("App Opened");
  }

  await nextMacrotask();

  expect(launcherDot()).toBe("error");
  devtools.unmount();
});

test("an error that was cleared away in the open panel does not light the launcher after it closes", async () => {
  const { trace } = createFailing();

  const { devtools, view, launcherDot } = mountDevtools({
    trace,
    initialIsOpen: true,
  });

  trace.start();
  trace.track("App Opened");
  await nextMacrotask();
  fireEvent.click(view().getByRole("button", { name: /clear/i }));
  await nextMacrotask();
  fireEvent.click(view().getByRole("button", { name: "Close devtools" }));

  expect(launcherDot()).toBe("started");
  devtools.unmount();
});
