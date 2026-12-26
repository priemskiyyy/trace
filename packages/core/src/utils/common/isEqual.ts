const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Whether two sanitized values say the same: plain data that holds no cycle, in whatever order its keys are. */
export const isEqual = (one: unknown, other: unknown): boolean => {
  if (Object.is(one, other)) {
    return true;
  }

  if (
    !isRecord(one) ||
    !isRecord(other) ||
    Array.isArray(one) !== Array.isArray(other)
  ) {
    return false;
  }

  const entries = Object.entries(one);

  return (
    entries.length === Object.keys(other).length &&
    entries.every(
      ([key, value]) => Object.hasOwn(other, key) && isEqual(value, other[key]),
    )
  );
};
