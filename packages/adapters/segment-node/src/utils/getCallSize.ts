/** The bytes of what a call hands over, as the JSON that Segment measures. */
export const getCallSize = (call: Record<string, unknown>) =>
  new TextEncoder().encode(JSON.stringify(call)).length;
