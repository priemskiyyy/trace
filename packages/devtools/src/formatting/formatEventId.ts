const VISIBLE_LENGTH = 8;

/** The end of an id, because ids that sort by time all begin alike. The whole id is in the row's title. */
export const formatEventId = (event: { id: string } | null) => {
  if (event === null) {
    return "";
  }

  return event.id.slice(-VISIBLE_LENGTH);
};
