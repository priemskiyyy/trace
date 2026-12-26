import { getCallSize } from "src/utils/getCallSize";
import { expect, test } from "vitest";

test("a call is measured in the bytes of its JSON, and not in characters", () => {
  expect(getCallSize({ a: "b" })).toBe(9);
  expect(getCallSize({ a: "é" })).toBe(10);
  expect(getCallSize({ a: undefined })).toBe(2);
});
