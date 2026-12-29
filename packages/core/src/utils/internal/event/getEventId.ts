import type { MappingLoss } from "src/types/MappingLoss";
import { observeRejection } from "src/utils/common/observeRejection";
import { createEventId } from "src/utils/internal/event/createEventId";

// PostHog's SDKs replace an id that is no UUID, and Mixpanel takes 36 letters, digits and dashes at most.
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const INVALID_ID: MappingLoss = Object.freeze({
  path: "id",
  reason: "invalid",
});

const askApplication = (createId: () => unknown) => {
  try {
    const answer = createId();

    observeRejection(answer);

    return answer;
  } catch {
    return null;
  }
};

/** The id of a new event: the application's when it is a UUID, and otherwise Trace's own with a loss that says so. */
export const getEventId = (createId: () => unknown) => {
  const id = askApplication(createId);

  if (typeof id === "string" && UUID.test(id)) {
    return { id, losses: [] };
  }

  return { id: createEventId(), losses: [INVALID_ID] };
};
