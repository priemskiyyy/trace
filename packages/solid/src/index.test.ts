import * as api from "src/index";
import { expect, test } from "vitest";

test("the entry exports exactly its public runtime names", () => {
  expect(Object.keys(api).sort()).toEqual([
    "TraceProvider",
    "useConsent",
    "useDestinationStatus",
    "useTrace",
    "useTraceStatus",
  ]);
});
