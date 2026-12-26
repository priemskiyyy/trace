import { isEqual } from "src/utils/common/isEqual";

export const getChangedEntries = (
  held: Record<string, unknown>,
  wanted: Record<string, unknown>,
) =>
  Object.entries(wanted).filter(
    ([key, value]) => !Object.hasOwn(held, key) || !isEqual(held[key], value),
  );
