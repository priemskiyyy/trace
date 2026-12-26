import { event, Trace } from "@priemskiyyy/trace";
import type { Destinations, TraceSchema } from "@priemskiyyy/trace";
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { render } from "@solidjs/testing-library";
import { createEffect, createSignal } from "solid-js";
import { TraceProvider } from "src/context/TraceProvider";
import { useConsent } from "src/primitives/useConsent";
import { useTrace } from "src/primitives/useTrace";
import type { RegisteredEvents, RegisteredPurpose } from "src/types/Register";
import { expect, test } from "vitest";

test("what a callback reads is not a dependency of the effect that made the change", () => {
  const instance = new Trace<
    RegisteredEvents,
    Destinations,
    TraceSchema,
    RegisteredPurpose
  >({
    events: { "App Opened": event() },
    destinations: { product: createMockAdapter().adapter },
    consent: { product: ["analytics"] },
  });

  const [route, setRoute] = createSignal("/");
  const [isAllowed, setIsAllowed] = createSignal(false);
  const heard: string[] = [];
  let runs = 0;

  const View = () => {
    const trace = useTrace();

    useConsent(({ analytics }) => {
      heard.push(`${analytics} at ${route()}`);
    });
    createEffect(() => {
      runs += 1;
      trace().consent.set({ analytics: isAllowed() ? "granted" : "unknown" });
    });

    return null;
  };

  const { unmount } = render(() => (
    <TraceProvider trace={instance}>
      <View />
    </TraceProvider>
  ));

  setIsAllowed(true);

  expect(heard).toEqual(["granted at /"]);
  expect(runs).toBe(2);

  setRoute("/checkout");

  expect(runs).toBe(2);
  unmount();
});
