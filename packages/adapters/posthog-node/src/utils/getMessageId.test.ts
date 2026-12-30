import { getMessageId, getMessageIds } from "src/utils/getMessageId";
import { expect, test } from "vitest";

test("a message is known by its uuid", () => {
  expect(getMessageId({ event: "App Opened", uuid: "id-1" })).toBe("id-1");
});

test.each([
  ["the sentence of an opted-out client", "Library is disabled."],
  ["null", null],
  ["nothing", undefined],
  ["a message without a uuid", { event: "App Opened" }],
  ["a uuid that is no text", { uuid: 1 }],
])("%s has no id", (_title, message) => {
  expect(getMessageId(message)).toBe(null);
});

test("a flush names what it sent, and anything else than a list names nothing", () => {
  expect(
    getMessageIds([{ uuid: "id-1" }, "a sentence", { uuid: "id-2" }]),
  ).toEqual(["id-1", null, "id-2"]);
  expect(getMessageIds("a sentence")).toEqual([]);
});
