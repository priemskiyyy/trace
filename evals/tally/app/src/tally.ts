/** What our counting service gives us. We cannot change it. */
export type TallySdk = {
  /**
   * Whom the tally counts under from now on. It keeps the member on the tablet,
   * so after a restart of the app it is still the one it was before.
   */
  setMember: (id: string) => void;
  currentMember: () => string | null;
  /** Forgets everything. The tally is then as it was when it was new: it knows no member, and it is paused. */
  clear: () => void;
  /** A new tally is paused. While it is paused it counts nothing, not by itself either. */
  resume: () => void;
  pause: () => void;
  /** The number of the till beside the tablet. When the till is asleep, the answer takes up to a minute. */
  till: () => Promise<number>;
  /** Counts under the current member. It answers `false`, and counts nothing, while it is paused. */
  count: (entry: TallyEntry) => boolean;
};

export type TallyEntry = {
  id: string;
  name: string;
  /** In milliseconds since 1970. */
  at: number;
  till: number;
  details: Record<string, string | number>;
};
