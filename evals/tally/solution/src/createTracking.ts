import { event, Trace } from "@priemskiyyy/trace";
import { fromTally } from "src/fromTally";
import type { TallySdk } from "src/tally";

export const createTracking = ({
  sdk,
  member,
  isAllowed,
}: {
  sdk: TallySdk;
  member: string | null;
  isAllowed: boolean;
}) => {
  const trace = new Trace({
    events: {
      "Item Added": event<{
        sku: string;
        price: number;
        gift?: { text: string };
      }>(),
    },
    destinations: { tally: fromTally({ sdk }) },
    consent: { tally: ["statistics"] },
  });

  // It may still know a customer from before the restart.
  if (sdk.currentMember() !== member) {
    sdk.clear();
  }

  if (member !== null) {
    trace.user({ id: member });
  }

  trace.consent.set({ statistics: isAllowed ? "granted" : "denied" });
  trace.start();

  return trace;
};
