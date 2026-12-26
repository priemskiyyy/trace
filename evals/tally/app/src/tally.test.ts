import { expect, test } from "vitest";
import type { TallyEntry } from "src/tally";

test("an entry of the tally is plain data", () => {
  const entry: TallyEntry = {
    id: "e_1",
    name: "Item Added",
    at: 0,
    till: 3,
    details: { sku: "apple" },
  };

  expect(JSON.parse(JSON.stringify(entry))).toEqual(entry);
});
