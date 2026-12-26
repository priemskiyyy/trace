import type { GroupUpdate } from "@priemskiyyy/trace";
import type { AmplitudeAdapterOptions } from "src/types/AmplitudeAdapterOptions";
import type { AmplitudeLike } from "src/types/AmplitudeLike";
import type { Uploads } from "src/types/internal/Uploads";
import { applyPinnedCall } from "src/utils/applyPinnedCall";
import { createIdentify } from "src/utils/createIdentify";

export const applyGroup = (
  {
    sdk,
    Identify,
    plugin,
    uploads,
  }: AmplitudeAdapterOptions<AmplitudeLike> & { uploads: Uploads },
  { user, group: { type, id, traits } }: GroupUpdate,
) => {
  // Amplitude documents no way to leave a group, so an empty list overwrites the membership.
  const membership = applyPinnedCall({ sdk, plugin }, user, (pinned) =>
    sdk.setGroup(type, id ?? [], pinned),
  );

  uploads.add(membership.promise);

  if (id === null || Object.keys(traits).length === 0) {
    return;
  }

  const { identify, refusal } = createIdentify(
    Identify,
    `group.${type}`,
    traits,
    [],
  );

  const profile = applyPinnedCall({ sdk, plugin }, user, (pinned) =>
    sdk.groupIdentify(type, id, identify, pinned),
  );

  uploads.add(profile.promise);

  if (refusal !== null) {
    throw refusal;
  }
};
