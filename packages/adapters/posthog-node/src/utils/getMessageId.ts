/** The id of a message the client queued or sent. An opted-out client tells a sentence instead of a message. */
export const getMessageId = (message: unknown) => {
  if (
    typeof message !== "object" ||
    message === null ||
    !("uuid" in message) ||
    typeof message.uuid !== "string"
  ) {
    return null;
  }

  return message.uuid;
};

/** The ids of the messages a flush sent. */
export const getMessageIds = (messages: unknown) => {
  if (!Array.isArray(messages)) {
    return [];
  }

  const list: unknown[] = messages;

  return list.map(getMessageId);
};
