import { getEventId } from "src/utils/internal/event/getEventId";
import { expect, test } from "vitest";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const LOST = [{ path: "id", reason: "invalid" }];

test.each([
  ["version 4", "5f0c1c9e-6b1e-4a53-9d0e-2f6a1d0c7b11"],
  ["version 7, which sorts by time", "0190163d-8694-739b-aea5-966c26f8ad90"],
  ["large letters", "0190163D-8694-739B-AEA5-966C26F8AD90"],
])("a UUID of the application is kept as it is: %s", (_, id) => {
  expect(getEventId(() => id)).toEqual({ id, losses: [] });
});

test.each([
  ["empty", ""],
  ["an id with a prefix", "evt_01h2xcejqtf2nbrexx3vqjhp41"],
  ["a UUID and more", "0190163d-8694-739b-aea5-966c26f8ad90\n"],
  ["a UUID without its dashes", "0190163d8694739baea5966c26f8ad90"],
  ["a number", 7],
  ["nothing", undefined],
  ["a promise of one", Promise.resolve("0190163d-8694-739b-aea5-966c26f8ad90")],
])("what is no UUID gives way to Trace's own: %s", (_, answer) => {
  const { id, losses } = getEventId(() => answer);

  expect(id).toMatch(UUID);
  expect(losses).toEqual(LOST);
});

test("a createId that throws gives way to Trace's own", () => {
  const { id, losses } = getEventId(() => {
    throw new Error("No random numbers here");
  });

  expect(id).toMatch(UUID);
  expect(losses).toEqual(LOST);
});
