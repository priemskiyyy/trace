import { createRoot } from "solid-js";
import { useTimeline } from "src/components/Timeline/useTimeline";
import { expect, test } from "vitest";

test("a timeline part used outside its timeline fails loudly", () => {
  expect(() =>
    createRoot((dispose) => {
      dispose();

      return useTimeline();
    }),
  ).toThrow(new Error("Timeline parts must be rendered inside <Timeline>."));
});
