import type { PostHogLike } from "src/types/PostHogLike";
import { getMessageId, getMessageIds } from "src/utils/getMessageId";

type Queue = {
  /** The id of the newest message the client has not sent. It sends in order, so without one nothing waits. */
  newest: string | null;
};

const queues = new WeakMap<PostHogLike, Queue>();

/** What the client holds, as it tells its listeners. A server creates a Trace for each request, so every client is listened to once. */
export const getQueue = (sdk: PostHogLike): Queue => {
  const known = queues.get(sdk);

  if (known !== undefined) {
    return known;
  }

  const queue: Queue = { newest: null };

  const remember = (message: unknown) => {
    queue.newest = getMessageId(message) ?? queue.newest;
  };

  queues.set(sdk, queue);
  sdk.on?.("capture", remember);
  sdk.on?.("identify", remember);
  sdk.on?.("flush", (messages) => {
    if (getMessageIds(messages).includes(queue.newest)) {
      queue.newest = null;
    }
  });

  return queue;
};
