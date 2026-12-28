import type { Action, Filed, Launch, Place } from "src/laws/World.fixture";
import { assertUnreachable } from "src/utils/common/assertUnreachable";

/*
 * What Trace promises for a story, as one loop over it. Written from the docs: consent.md says who
 * may get an event, users.md whose it is and what a switch drops, flush.md what waits for `start`,
 * and receipts.md what becomes of it.
 */

const CAPACITY = 2;

/** An event as it was tracked, and what the application had said about its person until then. */
type Entry = Filed & { isPlanSaid: boolean; isTeamSaid: boolean };

export const foldStory = (
  steps: Action[],
  { left, heldUser }: Launch = { left: null, heldUser: "keep" },
) => {
  const filed: Record<Place, Filed[]> = { free: [], gated: [] };
  const waiting: Record<Place, Entry[]> = { free: [], gated: [] };
  // What an earlier launch left with a provider, until a reset takes it away.
  const kept: Record<Place, Launch["left"]> = { free: left, gated: left };
  const receipts: Map<Place, string>[] = [];

  let isStarted = false;
  let isGranted = false;
  let user: string | null = null;
  let plan: number | undefined = undefined;
  let plans = 0;
  let team: string | null = null;
  let teams = 0;
  let isPlanSaid = false;
  let isTeamSaid = false;
  let hasSomebodyLeft = false;

  const land = (place: Place, number: number, outcome: string) => {
    receipts[number]?.set(place, outcome);
  };

  const dropWaiting = (places: Place[], reason: string) => {
    for (const place of places) {
      for (const { number } of waiting[place].splice(0)) {
        land(place, number, `dropped: ${reason}`);
      }
    }
  };

  const hand = (
    place: Place,
    { isPlanSaid: hasPlan, isTeamSaid: hasTeam, ...entry }: Entry,
  ) => {
    const rest = kept[place];

    filed[place].push(
      rest === null
        ? entry
        : {
            number: entry.number,
            user: entry.user ?? rest.user,
            plan: hasPlan ? entry.plan : rest.plan,
            team: hasTeam ? entry.team : rest.team,
          },
    );
    land(place, entry.number, "submitted");
  };

  const forgetEarlierLaunch = () => {
    const isStranger =
      heldUser === "reset" && user !== null && user !== left?.user;

    if (!isStarted || (!isStranger && !hasSomebodyLeft)) {
      return;
    }

    kept.free = null;
    kept.gated = isGranted ? null : kept.gated;
  };

  const track = () => {
    const places: Place[] = isGranted ? ["free", "gated"] : ["free"];

    const entry: Entry = {
      number: receipts.length,
      user,
      plan,
      team,
      isPlanSaid,
      isTeamSaid,
    };

    receipts.push(
      new Map(places.map((place): [Place, string] => [place, "waiting"])),
    );

    for (const place of places) {
      if (isStarted) {
        hand(place, entry);

        continue;
      }

      waiting[place].push(entry);

      if (waiting[place].length > CAPACITY) {
        const oldest = waiting[place].shift();

        land(place, oldest?.number ?? -1, "dropped: buffer-overflow");
      }
    }
  };

  const signIn = (next: string | null) => {
    if (user !== null && user !== next) {
      plan = undefined;
      team = null;
      isPlanSaid = false;
      isTeamSaid = false;
      hasSomebodyLeft = true;
      dropWaiting(["free", "gated"], "identity-changed");
    }

    user = next;
  };

  for (const step of steps) {
    if (step === "start") {
      isStarted = true;
      forgetEarlierLaunch();

      for (const place of ["free", "gated"] satisfies Place[]) {
        for (const entry of waiting[place].splice(0)) {
          hand(place, entry);
        }
      }
    } else if (step === "track") {
      track();
    } else if (step === "ada" || step === "bob") {
      signIn(step);
    } else if (step === "out") {
      signIn(null);
    } else if (step === "trait") {
      plans += 1;
      plan = plans;
      isPlanSaid = true;
    } else if (step === "untrait") {
      plan = undefined;
      isPlanSaid = true;
    } else if (step === "join") {
      teams += 1;
      team = `t_${teams}`;
      isTeamSaid = true;
    } else if (step === "leave") {
      team = null;
      isTeamSaid = true;
    } else if (step === "grant") {
      isGranted = true;
    } else if (step === "deny") {
      isGranted = false;
      dropWaiting(["gated"], "consent");
    } else if (step === "flush") {
      continue;
    } else {
      assertUnreachable(step);
    }

    forgetEarlierLaunch();
  }

  return {
    filed,
    receipts: receipts.map((receipt) =>
      [...receipt].map(([place, said]) => `${place}=${said}`).join(" "),
    ),
  };
};
