import { TraceError } from "@priemskiyyy/trace";
import type { FlushResult } from "@priemskiyyy/trace";
import type { PostHogLike } from "src/types/PostHogLike";
import { LOSS_ERROR_NAME } from "src/utils/constants/errors";
import { getMessageIds } from "src/utils/getMessageId";
import { getQueue } from "src/utils/getQueue";

/**
 * Flushes the client, and answers for everything it held. posthog-node 5
 * rejects when something did not arrive. Version 6 always resolves: it tells
 * its listeners what it lost, and says nothing about what the network kept in
 * its queue.
 */
export const createFlush = (sdk: PostHogLike) => {
  const queue = getQueue(sdk);

  return async (): Promise<FlushResult> => {
    // The client tells what it queued a few microtasks after the call.
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });

    // Sent in order, so this one answers for all before it. What another request adds from here on is not this flush's.
    const { newest } = queue;
    const losses: Error[] = [];

    let isSent = newest === null;

    const stopErrors = sdk.on?.("error", (error) => {
      if (error instanceof Error && error.name === LOSS_ERROR_NAME) {
        losses.push(error);
      }
    });

    const stopFlushes = sdk.on?.("flush", (messages) => {
      isSent = isSent || getMessageIds(messages).includes(newest);
    });

    try {
      await sdk.flush();
    } catch (error) {
      // Version 5 told it here: a refused batch is gone, and one the network kept is told again.
      queue.newest = null;

      throw error;
    } finally {
      stopErrors?.();
      stopFlushes?.();
    }

    const [loss] = losses;

    if (loss !== undefined) {
      return { status: "failed", error: loss };
    }

    if (!isSent) {
      return {
        status: "failed",
        error: new TraceError({
          code: "DELIVERY_FAILED",
          message:
            "posthog-node has not delivered everything it was given. What the network kept from PostHog stays in its queue for the next flush.",
        }),
      };
    }

    return { status: "flushed" };
  };
};
