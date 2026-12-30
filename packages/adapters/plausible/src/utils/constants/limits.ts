/** Plausible keeps at most 30 custom properties on one event and discards the rest. */
export const MAX_PROPERTIES = 30;

/**
 * Plausible refuses an event with a custom property name over 300 bytes. Its
 * documentation says characters, its server counts bytes of UTF-8.
 */
export const MAX_NAME_BYTES = 300;

/** Plausible refuses an event with a custom property value over 2000 bytes, as for names. */
export const MAX_VALUE_BYTES = 2000;
