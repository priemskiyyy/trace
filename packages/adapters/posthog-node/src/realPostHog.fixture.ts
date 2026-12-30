import { PostHog } from "posthog-node";
import { PostHog as PostHog5 } from "posthog-node-5";
import { onTestFinished } from "vitest";

type Wire = {
  event: string;
  uuid: string;
  properties: Record<string, unknown>;
  options?: { process_person_profile?: boolean };
  session_id?: string;
};

/** What PostHog answers to one batch: a status, `null` for a dead network, or the events it drops from a batch it took. */
type Answer = number | null | { dropped: string[] };

type Client = typeof PostHog5 | typeof PostHog;

/** Both versions the adapter takes. Each sends to its own address, in its own shape. */
export const CLIENTS: { version: "5.52.6" | "6.13.5"; Client: Client }[] = [
  { version: "5.52.6", Client: PostHog5 },
  { version: "6.13.5", Client: PostHog },
];

// Version 6 lifts these two out of the properties. PostHog reads the same from both.
const readWire = ({ options, session_id, ...message }: Wire) => ({
  ...message,
  properties: {
    ...message.properties,
    ...(options?.process_person_profile === false
      ? { $process_person_profile: false }
      : {}),
    ...(session_id === undefined ? {} : { $session_id: session_id }),
  },
});

const getResults = (batch: Wire[], dropped: string[]) =>
  Object.fromEntries(
    batch.map(({ event, uuid }) => [
      uuid,
      dropped.includes(event)
        ? { result: "drop", details: "quota_limited" }
        : { result: "ok" },
    ]),
  );

/** The real client with its fetch option: every batch lands here, and nothing reaches the network. */
export const createRealPostHog = (
  Client: Client,
  options: { disabled?: boolean } = {},
) => {
  const sent: unknown[] = [];

  const state: { answer: Answer; onBatch: () => void } = {
    answer: 200,
    onBatch: () => {},
  };

  const client = new Client("phc_trace_test", {
    host: "https://posthog.example.test",
    flushAt: 1_000,
    flushInterval: 0,
    fetchRetryCount: 0,
    disableCompression: true,
    ...options,
    fetch: async (_url, { body }) => {
      if (typeof body !== "string") {
        throw new Error("posthog-node sent a body that is no text.");
      }

      const { batch }: { batch: Wire[] } = JSON.parse(body);
      const { answer } = state;

      sent.push(...batch.map(readWire));
      state.onBatch();

      // As a network does, it answers later.
      await new Promise((resolve) => setTimeout(resolve, 2));

      if (answer === null) {
        throw new TypeError("fetch failed");
      }

      const isTaken = typeof answer === "object";
      const results = getResults(batch, isTaken ? answer.dropped : []);

      return {
        status: isTaken ? 200 : answer,
        text: async () => JSON.stringify({ results }),
        json: async () => ({ results }),
      };
    },
  });

  onTestFinished(async () => {
    state.answer = 200;
    await client.shutdown();
  });

  return { client, sent, state };
};
