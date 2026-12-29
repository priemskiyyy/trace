import { formatEventId } from "src/formatting/formatEventId";
import { expect, test } from "vitest";

test("an event id is shortened for the row, and absent when the row has none", () => {
  expect(formatEventId({ id: "5f0c1c9e-6b1e-4a53-9d0e-2f6a1d0c7b11" })).toBe(
    "1d0c7b11",
  );
  expect(formatEventId({ id: "short" })).toBe("short");
  expect(formatEventId(null)).toBe("");
});

test("two events of the same minute look different, also when their ids sort by time", () => {
  expect(
    formatEventId({ id: "0190163d-8694-739b-aea5-966c26f8ad90" }),
  ).not.toBe(formatEventId({ id: "0190163d-8695-7c02-9f11-4be07d3a5c21" }));
});
