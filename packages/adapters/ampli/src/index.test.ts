import * as api from "src/index";
import { expect, test } from "vitest";

test("the package exposes its ampli factory, fromAmpli and identityPlugin and nothing else", () => {
  expect(Object.keys(api)).toEqual(["ampli", "fromAmpli", "identityPlugin"]);
});
