import type { AnalyticsAdapter, MappingLoss } from "@priemskiyyy/trace";
import type { TallySdk } from "src/tally";

export const fromTally = ({
  sdk,
}: {
  sdk: TallySdk;
}): AnalyticsAdapter<TallySdk> => ({
  name: "tally",
  open: () => {
    let isCollecting: boolean | null = null;

    const switchCollection = (enabled: boolean) => {
      if (enabled) {
        sdk.resume();

        return;
      }

      sdk.pause();
    };

    return {
      native: sdk,
      track: async (event, { signal, currentGeneration }) => {
        const till = await sdk.till();

        if (currentGeneration() !== event.identity.generation) {
          return { status: "skipped", reason: "auth-subject-mismatch" };
        }

        if (signal.aborted) {
          return { status: "indeterminate", reason: "ambiguous" };
        }

        const details: Record<string, string | number> = {};
        const losses: MappingLoss[] = [];

        for (const [key, value] of Object.entries(event.properties)) {
          if (typeof value === "string" || typeof value === "number") {
            details[key] = value;
            continue;
          }

          losses.push({ path: `properties.${key}`, reason: "unsupported" });
        }

        const isCounted = sdk.count({
          id: event.id,
          name: event.name,
          at: event.timestamp,
          till,
          details,
        });

        if (!isCounted) {
          return { status: "dropped", reason: "provider-filtered", losses };
        }

        return { status: "submitted", evidence: "sdk-call-returned", losses };
      },
      identify: ({ user }) => {
        sdk.setMember(user.id);
      },
      reset: () => {
        sdk.clear();

        // Clearing pauses the tally, and Trace switches it only when consent changes.
        if (isCollecting !== null) {
          switchCollection(isCollecting);
        }
      },
      collection: (enabled) => {
        isCollecting = enabled;
        switchCollection(enabled);
      },
    };
  },
});
