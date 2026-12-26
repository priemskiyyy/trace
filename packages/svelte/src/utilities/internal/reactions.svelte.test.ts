import { event, Trace } from "@priemskiyyy/trace";
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { flushSync } from "svelte";
import { expect, test } from "vitest";
import { useObservableValue } from "./useObservableValue.svelte.js";

test("what a callback reads is not a dependency of the effect that made the change", () => {
  const trace = new Trace({
    events: { "App Opened": event() },
    destinations: { product: createMockAdapter().adapter },
    consent: { product: ["analytics"] },
  });

  const heard: string[] = [];
  let route = $state("/");
  let isAllowed = $state(false);
  let runs = 0;

  const release = $effect.root(() => {
    useObservableValue(
      () => trace.consent,
      trace.consent.get(),
      ({ analytics }) => {
        heard.push(`${analytics} at ${route}`);
      },
    );
    $effect(() => {
      runs += 1;
      trace.consent.set({ analytics: isAllowed ? "granted" : "unknown" });
    });
  });

  flushSync();
  isAllowed = true;
  flushSync();

  expect(heard).toEqual(["granted at /"]);
  expect(runs).toBe(2);

  route = "/checkout";
  flushSync();

  expect(runs).toBe(2);
  release();
});
