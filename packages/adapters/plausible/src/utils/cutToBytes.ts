const encoder = new TextEncoder();

/** The longest start of the text that takes at most so many bytes of UTF-8, in whole characters. */
export const cutToBytes = (text: string, bytes: number) =>
  text.slice(0, encoder.encodeInto(text, new Uint8Array(bytes)).read);
