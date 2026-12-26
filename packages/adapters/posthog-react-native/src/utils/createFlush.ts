import { TraceError } from "@priemskiyyy/trace";
import type { FlushResult } from "@priemskiyyy/trace";
import type { PostHogLike } from "src/types/PostHogLike";
import { NETWORK_ERROR_NAME } from "src/utils/constants/errors";
import { QUEUE_KEY } from "src/utils/constants/storage";

type TellingPostHog = PostHogLike & {
  on: (
    type: "flush" | "error",
    listener: (told: unknown) => void,
  ) => () => void;
};

const isTelling = (sdk: PostHogLike): sdk is TellingPostHog =>
  "on" in sdk && typeof sdk.on === "function";

const getIds = (messages: unknown[]) =>
  messages.flatMap((message) => {
    if (
      typeof message !== "object" ||
      message === null ||
      !("uuid" in message) ||
      typeof message.uuid !== "string"
    ) {
      return [];
    }

    return [message.uuid];
  });

const getQueuedIds = (sdk: PostHogLike) => {
  const queue: unknown = sdk.getPersistedProperty(QUEUE_KEY);

  if (!Array.isArray(queue)) {
    return [];
  }

  return getIds(
    queue.flatMap((item: unknown) =>
      typeof item === "object" && item !== null && "message" in item
        ? [item.message]
        : [],
    ),
  );
};

// What the network cost stays in the queue, and is sent again.
const isRefusal = (error: unknown) =>
  !(error instanceof Error) || error.name !== NETWORK_ERROR_NAME;

/**
 * Flushes the client, and answers for every event it had queued. An upload the
 * client began itself is waited for without its error, and what PostHog
 * refuses leaves the queue, so an empty queue proves nothing. An upload that
 * ends with an error does not tell which of its batches PostHog accepted
 * before, so an event nobody heard of is refused only when a refusal was told.
 */
export const createFlush =
  (sdk: PostHogLike) => async (): Promise<FlushResult> => {
    // Without its events, all the client says is that it is done.
    if (!isTelling(sdk)) {
      await sdk.flush();

      return { status: "flushed" };
    }

    const waiting = new Set(getQueuedIds(sdk));

    let isRefused = false;

    const stopErrors = sdk.on("error", (error) => {
      isRefused = isRefused || isRefusal(error);
    });

    const stopFlushes = sdk.on("flush", (messages) => {
      if (!Array.isArray(messages)) {
        return;
      }

      for (const id of getIds(messages)) {
        waiting.delete(id);
      }
    });

    try {
      await sdk.flush();
    } finally {
      stopErrors();
      stopFlushes();
    }

    if (!isRefused || waiting.size === 0) {
      return { status: "flushed" };
    }

    return {
      status: "failed",
      error: new TraceError({
        code: "DELIVERY_FAILED",
        message:
          "PostHog refused at least one upload of the events the client had queued.",
      }),
    };
  };
