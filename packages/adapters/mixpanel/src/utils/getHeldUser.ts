import type { MixpanelLike } from "src/types/MixpanelLike";

/**
 * The user Mixpanel still holds. It keeps what a `before_identify` hook made
 * of the id, so with such a hook it cannot tell the user, and answers `null`.
 */
export const getHeldUser = (sdk: MixpanelLike) => {
  const hooks = sdk.get_config?.("hooks");
  const held = sdk.get_property?.("$user_id");

  if (typeof hooks !== "object" || hooks === null || typeof held !== "string") {
    return null;
  }

  return "before_identify" in hooks ? null : held;
};
