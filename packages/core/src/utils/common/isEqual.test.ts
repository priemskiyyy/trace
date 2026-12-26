import { isEqual } from "src/utils/common/isEqual";
import { expect, test } from "vitest";

test.each([
  [
    { a: [1, { b: null }], c: "x" },
    { c: "x", a: [1, { b: null }] },
  ],
  [[], []],
  [Number.NaN, Number.NaN],
])("%j and %j say the same", (one, other) => {
  expect(isEqual(one, other)).toBe(true);
});

test.each([
  [
    ["a", "b"],
    ["b", "a"],
  ],
  [["a"], ["a", "b"]],
  [["a", "b"], ["a"]],
  [[], {}],
  [["a"], { 0: "a" }],
  [{ a: undefined }, { b: undefined }],
  [{ a: { b: 1 } }, { a: { b: 2 } }],
  [{ a: 1 }, null],
  [null, { a: 1 }],
  ["1", 1],
  [0, -0],
])("%j and %j differ", (one, other) => {
  expect(isEqual(one, other)).toBe(false);
});
