import { createComponent } from "solid-js";
import { render } from "solid-js/web";

import { EmbeddedDevtools } from "src/components/EmbeddedDevtools";
import type { ObservedTrace } from "src/types/internal/ObservedTrace";
import type { TraceDevtoolsPanelOptions } from "src/types/TraceDevtoolsPanelOptions";
import type { TraceDevtoolsTheme } from "src/types/TraceDevtoolsTheme";
import { createInspectorInputs } from "src/utils/createInspectorInputs";

type MountedPanel = {
  container: HTMLElement;
  host: HTMLElement;
  dispose: () => void;
};

/**
 * The inspector without its launcher, close button, dock or resize handle,
 * filling an element of your own, such as a TanStack Devtools pane. It records
 * and reads the Trace exactly as `TraceDevtools` does.
 *
 * @example
 * ```ts
 * const panel = new TraceDevtoolsPanel({ trace, maxEvents: 500 });
 *
 * panel.mount(document.body.appendChild(document.createElement("div")));
 * ```
 */
export class TraceDevtoolsPanel {
  #inputs: ReturnType<typeof createInspectorInputs>;
  #mounted: MountedPanel | null = null;

  constructor(options: TraceDevtoolsPanelOptions) {
    this.#inputs = createInspectorInputs(options);
  }

  /**
   * Renders the inspector into a shadow root of its own inside `container` and
   * starts recording. Mounting into the same element again only applies the
   * theme, and mounting into another element moves the inspector there.
   *
   * @example
   * ```ts
   * panel.mount(element, { theme: "dark" });
   * ```
   */
  mount = (
    container: HTMLElement,
    { theme }: { theme?: TraceDevtoolsTheme | undefined } = {},
  ) => {
    const { host } =
      this.#mounted?.container === container
        ? this.#mounted
        : this.#mountIn(container);

    if (theme === undefined) {
      host.removeAttribute("data-theme");

      return;
    }

    host.setAttribute("data-theme", theme);
  };

  /**
   * Removes the inspector and stops recording. Recorded events survive until
   * the next mount, and unmounting twice does nothing.
   *
   * @example
   * ```ts
   * panel.unmount();
   * ```
   */
  unmount = () => {
    if (this.#mounted === null) {
      return;
    }

    this.#mounted.dispose();
    this.#mounted.host.remove();
    this.#mounted = null;
  };

  /**
   * Points the inspector at another Trace, for example after the application
   * replaced its own.
   *
   * @example
   * ```ts
   * panel.setTrace(nextTrace);
   * ```
   */
  setTrace = (trace: ObservedTrace) => {
    this.#inputs.setTrace(() => trace);
  };

  /**
   * Changes how many events are kept, clamped to 1 to 1000. The oldest beyond
   * the new limit are forgotten.
   *
   * @example
   * ```ts
   * panel.setMaxEvents(500);
   * ```
   */
  setMaxEvents = (maxEvents: number) => {
    this.#inputs.setMaxEvents(maxEvents);
  };

  #mountIn(container: HTMLElement) {
    this.unmount();

    const host = document.createElement("div");

    const dispose = render(
      () =>
        createComponent(EmbeddedDevtools, {
          trace: this.#inputs.trace,
          maxEvents: this.#inputs.maxEvents,
          log: this.#inputs.log,
        }),
      host.attachShadow({ mode: "open" }),
    );

    const mounted = { container, host, dispose };

    container.append(host);
    this.#mounted = mounted;

    return mounted;
  }
}
