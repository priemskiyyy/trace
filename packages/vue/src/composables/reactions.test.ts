import { event, Trace } from "@priemskiyyy/trace";
import type { Destinations, TraceSchema } from "@priemskiyyy/trace";
import { createMockAdapter } from "@priemskiyyy/trace/mock";
import { mount } from "@vue/test-utils";
import { useConsent } from "src/composables/useConsent";
import { useTrace } from "src/composables/useTrace";
import { TraceProvider } from "src/context/TraceProvider";
import type { RegisteredEvents, RegisteredPurpose } from "src/types/Register";
import { expect, test } from "vitest";
import { defineComponent, h, nextTick, ref, watch, watchEffect } from "vue";

const createTrace = () =>
  new Trace<RegisteredEvents, Destinations, TraceSchema, RegisteredPurpose>({
    events: { "App Opened": event() },
    destinations: { product: createMockAdapter().adapter },
    consent: { product: ["analytics", "advertising"] },
  });

test("the consent ref follows a decision made by a synchronous watcher of that ref as the component mounts", async () => {
  const instance = createTrace();

  // Restored before the application mounts.
  instance.consent.set({ analytics: "granted" });

  const View = defineComponent(() => {
    const trace = useTrace();
    const consent = useConsent();

    watch(
      consent,
      ({ analytics, advertising }) => {
        if (analytics === "granted" && advertising === "unknown") {
          trace.value.consent.set({ advertising: "denied" });
        }
      },
      { flush: "sync" },
    );

    return () => h("span", JSON.stringify(consent.value));
  });

  const view = mount(TraceProvider, {
    props: { trace: instance },
    slots: { default: () => h(View) },
  });

  await nextTick();

  expect(instance.consent.get()).toEqual({
    analytics: "granted",
    advertising: "denied",
  });
  expect(view.text()).toBe(JSON.stringify(instance.consent.get()));
  view.unmount();
});

test("what a callback reads is not a dependency of the effect that made the change", async () => {
  const instance = createTrace();
  const route = ref("/");
  const isAllowed = ref(false);
  const heard: string[] = [];
  let runs = 0;

  const View = defineComponent(() => {
    const trace = useTrace();

    useConsent(({ analytics }) => {
      heard.push(`${analytics} at ${route.value}`);
    });
    watchEffect(() => {
      runs += 1;
      trace.value.consent.set({
        analytics: isAllowed.value ? "granted" : "unknown",
      });
    });

    return () => null;
  });

  const view = mount(TraceProvider, {
    props: { trace: instance },
    slots: { default: () => h(View) },
  });

  isAllowed.value = true;
  await nextTick();

  expect(heard).toEqual(["granted at /"]);
  expect(runs).toBe(2);

  route.value = "/checkout";
  await nextTick();

  expect(runs).toBe(2);
  view.unmount();
});
