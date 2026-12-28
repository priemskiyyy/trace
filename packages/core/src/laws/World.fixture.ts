import type { AnalyticsAdapter } from "src/types/AnalyticsAdapter";
import type { Receipt } from "src/types/Receipt";
import type { TrackedEvent } from "src/types/TrackedEvent";
import { assertUnreachable } from "src/utils/common/assertUnreachable";
import { event } from "src/utils/event";
import { Trace } from "src/utils/Trace";

export type Action =
  | "start"
  | "track"
  | "ada"
  | "bob"
  | "out"
  | "trait"
  | "untrait"
  | "join"
  | "leave"
  | "grant"
  | "deny"
  | "flush";

/** Where an application can do something while Trace is still at work. */
export type Moment =
  | "events listener"
  | "event accepted"
  | "event landed"
  | "consent changed"
  | "destination ready"
  | "provider identity"
  | "provider track"
  | "provider collection";

export type Story = {
  steps: Action[];
  inside: { moment: Moment; action: Action } | null;
};

export type Place = "free" | "gated";

/** What a provider's console would show for one event. */
export type Filed = {
  number: number;
  user: string | null;
  plan: unknown;
  team: string | null;
};

/** What both providers still hold from an earlier launch, and what Trace was told to do about it. */
export type Launch = {
  left: Omit<Filed, "number"> | null;
  heldUser: "keep" | "reset";
};

const FRESH: Launch = { left: null, heldUser: "keep" };

const EVENTS = { Tapped: event<{ number: number }>() };

const CAPACITY = 2;

// More than any short story can cause by itself.
const ENDLESS = 400;

/** One Trace over two providers, `gated` behind consent, each of which files an event under whoever it holds. */
export class World {
  problems: string[] = [];
  filed: Record<Place, Filed[]> = { free: [], gated: [] };
  receipts: Receipt<Place>[] = [];
  /** Every identity step of a provider, and every time it was asked whom it holds. */
  heard: Record<Place, string[]> = { free: [], gated: [] };
  asked: Record<Place, number> = { free: 0, gated: 0 };
  /** How many flushes said that they had drained. */
  drained = 0;
  #isSlow: boolean;
  #answers: (() => void)[] = [];
  #changes = 0;
  #launch: Launch;
  #isReset: Record<Place, boolean> = { free: false, gated: false };
  #owners: Omit<Filed, "number">[] = [];
  #held: Record<Place, Omit<Filed, "number">> = {
    free: { user: null, plan: undefined, team: null },
    gated: { user: null, plan: undefined, team: null },
  };
  #user: string | null = null;
  #plan: unknown = undefined;
  #plans = 0;
  #team: string | null = null;
  #teams = 0;
  #isGranted = false;
  #isStarted = false;
  #reactions = 0;
  #inside: Story["inside"];
  #trace;

  constructor({
    inside,
    launch = FRESH,
    isSlow = false,
  }: Pick<Story, "inside"> & { launch?: Launch; isSlow?: boolean }) {
    this.#inside = inside;
    this.#isSlow = isSlow;
    this.#launch = launch;

    if (launch.left !== null) {
      this.#held = { free: { ...launch.left }, gated: { ...launch.left } };
    }

    this.#trace = new Trace({
      events: EVENTS,
      destinations: {
        free: this.#createProvider("free"),
        gated: this.#createProvider("gated"),
      },
      consent: { gated: ["analytics"] },
      buffer: { capacity: CAPACITY },
      heldUser: launch.heldUser,
      now: () => 0,
    });
    this.#listen();
  }

  act = (action: Action) => {
    if (action === "start") {
      this.#isStarted = true;
      this.#trace.start();
    } else if (action === "track") {
      const number = this.#owners.length;

      this.#owners.push({
        user: this.#user,
        plan: this.#plan,
        team: this.#team,
      });
      this.receipts[number] = this.#trace.track("Tapped", { number });
    } else if (action === "ada" || action === "bob") {
      this.#signIn(action);
      this.#trace.user({ id: action });
    } else if (action === "out") {
      this.#signIn(null);
      this.#trace.user(null);
    } else if (action === "trait") {
      // At every callback the same one, or each change would ask for the next.
      this.#plans += this.#reactions === 0 ? 1 : 0;
      this.#plan = this.#reactions === 0 ? this.#plans : "said inside";
      this.#trace.traits({ plan: this.#plan });
    } else if (action === "untrait") {
      this.#plan = undefined;
      this.#trace.traits({ plan: null });
    } else if (action === "join") {
      this.#teams += this.#reactions === 0 ? 1 : 0;
      this.#team = this.#reactions === 0 ? `t_${this.#teams}` : "said inside";
      this.#trace.group("team", { id: this.#team });
    } else if (action === "leave") {
      this.#team = null;
      this.#trace.group("team", null);
    } else if (action === "grant") {
      this.#isGranted = true;
      this.#trace.consent.set({ analytics: "granted" });
    } else if (action === "deny") {
      this.#isGranted = false;
      this.#trace.consent.set({ analytics: "denied" });
    } else if (action === "flush") {
      this.#flush();
    } else {
      assertUnreachable(action);
    }
  };

  step = (action: Action) => {
    this.act(action);
    this.#checkKept();
  };

  /** Lets the slow providers answer one after the other, until nothing waits for them. */
  settle = async () => {
    await this.#rest();

    for (let answer = this.#answers.shift(); answer !== undefined;) {
      answer();
      await this.#rest();
      answer = this.#answers.shift();
    }
  };

  end = () => {
    this.#checkOrder();
    this.#checkReceipts();
    this.#checkCaughtUp();
  };

  /** After everything was read, because what still waits is dropped. */
  close = () => {
    this.#inside = null;
    this.#trace.dispose();
  };

  describeReceipts = () =>
    this.receipts.map((receipt) => {
      const status = receipt.status.get();

      if (status.state === "dropped") {
        return `dropped: ${status.reason}`;
      }

      return Object.entries(status.outcomes)
        .map(([name, outcome]) => {
          if (outcome === null) {
            return `${name}=waiting`;
          }

          return outcome.status === "dropped"
            ? `${name}=dropped: ${outcome.reason}`
            : `${name}=${outcome.status}`;
        })
        .join(" ");
    });

  // Long enough for every promise between an answer and a flush.
  async #rest() {
    for (let turn = 0; turn < 30; turn += 1) {
      await null;
    }
  }

  #answer<TAnswer>(answer: () => TAnswer) {
    if (!this.#isSlow) {
      return answer();
    }

    return new Promise<TAnswer>((resolve) => {
      this.#answers.push(() => resolve(answer()));
    });
  }

  async #flush() {
    const count = this.#owners.length;
    const user = this.#user;
    const changes = this.#changes;
    const { drained } = await this.#trace.flush();

    if (!drained) {
      return;
    }

    this.drained += 1;

    const waiting = this.receipts
      .slice(0, count)
      .filter(({ status }) => status.get().state === "pending");

    if (waiting.length > 0) {
      this.#blame("a flush that drained leaves no event of before waiting");
    }

    if (changes !== this.#changes || this.#isLeftWith("free", user)) {
      return;
    }

    if (this.#held.free.user !== user) {
      this.#blame("a flush that drained has told who was signed in");
    }
  }

  // Signing in keeps what an anonymous visitor said about themselves. Any other change forgets it.
  #signIn(user: string | null) {
    if (this.#user !== null && this.#user !== user) {
      this.#plan = undefined;
      this.#team = null;
    }

    this.#user = user;
    this.#changes += 1;
  }

  #react(moment: Moment) {
    if (this.#inside?.moment !== moment) {
      return;
    }

    this.#reactions += 1;

    if (this.#reactions > ENDLESS) {
      this.#blame("what an application does at every callback comes to an end");

      return;
    }

    this.act(this.#inside.action);
  }

  #blame(law: string) {
    if (!this.problems.includes(law)) {
      this.problems.push(law);
    }
  }

  #listen() {
    const { events, diagnostics, consent } = this.#trace;

    events.subscribe(() => this.#react("events listener"));
    consent.subscribe(() => this.#react("consent changed"));
    diagnostics.events.subscribe(({ type }) => {
      if (type === "event accepted") {
        this.#react("event accepted");
      }

      if (type === "event submitted" || type === "event dropped") {
        this.#react("event landed");
      }

      if (type === "destination ready") {
        this.#react("destination ready");
      }
    });
  }

  #checkAllowed(place: Place) {
    if (!this.#isStarted) {
      this.#blame("before start no provider hears anything");
    }

    if (place === "gated" && !this.#isGranted) {
      this.#blame("without consent a provider hears nothing");
    }
  }

  #createProvider(place: Place): AnalyticsAdapter<null> {
    const held = this.#held[place];

    const hear = (step: string) => {
      this.heard[place].push(step);
      this.#checkAllowed(place);
      this.#react("provider identity");
    };

    return {
      name: place,
      open: () => ({
        native: null,
        track: (tracked) => {
          this.#checkAllowed(place);
          this.#file(place, tracked);
          this.#react("provider track");

          return this.#answer(() => ({
            status: "submitted",
            evidence: "sdk-call-returned",
          }));
        },
        identify: ({ user }) => {
          const answer = this.#answer(() => {
            held.user = user.id;
          });

          hear(`identify ${user.id}`);

          return answer;
        },
        traits: ({ set, remove }) => {
          held.plan = remove.includes("plan") ? undefined : set["plan"];
          hear(`plan ${String(held.plan)}`);
        },
        group: ({ group }) => {
          held.team = group.id;
          hear(`team ${group.id}`);
        },
        reset: () => {
          held.user = null;
          held.plan = undefined;
          held.team = null;
          this.#isReset[place] = true;
          hear("reset");
        },
        heldUser: () => {
          this.asked[place] += 1;
          this.#checkAllowed(place);
          this.#react("provider identity");

          return this.#answer(() => held.user);
        },
        collection: () => this.#react("provider collection"),
      }),
    };
  }

  /** Whether what an earlier launch left may still be there. Nobody can know it as long as nobody signs in. */
  #isLeftWith(place: Place, user: string | null) {
    const { left, heldUser } = this.#launch;

    if (left === null || this.#isReset[place]) {
      return false;
    }

    return heldUser === "keep" || user === null || user === left.user;
  }

  #file(place: Place, { properties, identity }: TrackedEvent) {
    const number = Number(properties["number"]);
    const owner = this.#owners[number];
    const { user, plan, team } = this.#held[place];

    this.filed[place].push({ number, user, plan, team });

    if (owner?.user !== (identity.user?.id ?? null)) {
      this.#blame("an event carries the person who was there");
    }

    if (owner?.team !== (identity.groups["team"]?.id ?? null)) {
      this.#blame("an event carries the group of its moment");
    }

    if (this.#isLeftWith(place, owner?.user ?? null)) {
      return;
    }

    if (user !== owner?.user) {
      this.#blame("an event is filed under the person who was there");
    }

    if (plan !== owner?.plan) {
      this.#blame("an event is filed with the traits of its moment");
    }

    if (team !== owner?.team) {
      this.#blame("an event is filed under the group of its moment");
    }
  }

  #checkKept() {
    const kept = this.#trace.diagnostics
      .get()
      .destinations.find(({ name }) => name === "gated");

    if (!this.#isGranted && (kept?.buffered ?? 0) > 0) {
      this.#blame("without consent nothing is kept");
    }
  }

  #checkOrder() {
    for (const filed of Object.values(this.filed)) {
      const numbers = filed.map(({ number }) => number);

      if (numbers.some((number, at) => number <= (numbers[at - 1] ?? -1))) {
        this.#blame("events arrive once and in their order");
      }
    }
  }

  #checkReceipts() {
    for (const [number, receipt] of this.receipts.entries()) {
      const status = receipt.status.get();
      const outcomes = status.state === "dropped" ? {} : status.outcomes;

      for (const [place, filed] of Object.entries(this.filed)) {
        const outcome = new Map(Object.entries(outcomes)).get(place);
        const isFiled = filed.some((entry) => entry.number === number);

        if ((outcome?.status === "submitted") !== isFiled) {
          this.#blame("a receipt says what happened");
        }
      }

      if (this.#isStarted && status.state === "pending") {
        this.#blame("every event ends in one receipt");
      }
    }
  }

  #checkCaughtUp() {
    const places: Place[] = this.#isGranted ? ["free", "gated"] : ["free"];

    if (!this.#isStarted) {
      return;
    }

    for (const place of places) {
      const { user, plan, team } = this.#held[place];

      if (this.#isLeftWith(place, this.#user)) {
        continue;
      }

      if (user !== this.#user || plan !== this.#plan || team !== this.#team) {
        this.#blame("a provider holds the current person when nothing waits");
      }
    }
  }
}
