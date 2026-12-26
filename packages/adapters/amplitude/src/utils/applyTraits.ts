import type { TraitsUpdate } from "@priemskiyyy/trace";
import type { AmplitudeAdapterOptions } from "src/types/AmplitudeAdapterOptions";
import type { AmplitudeLike } from "src/types/AmplitudeLike";
import type { Uploads } from "src/types/internal/Uploads";
import { applyPinnedCall } from "src/utils/applyPinnedCall";
import { createIdentify } from "src/utils/createIdentify";

export const applyTraits = (
  {
    sdk,
    Identify,
    plugin,
    uploads,
  }: AmplitudeAdapterOptions<AmplitudeLike> & { uploads: Uploads },
  { user, set, remove }: TraitsUpdate,
) => {
  const { identify, refusal } = createIdentify(Identify, "traits", set, remove);

  const { promise } = applyPinnedCall({ sdk, plugin }, user, (pinned) =>
    sdk.identify(identify, pinned),
  );

  uploads.add(promise);

  if (refusal !== null) {
    throw refusal;
  }
};
