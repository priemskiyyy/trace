/** Where a call hands its upload over, for the next flush to wait for. */
export type Uploads = { add: (upload: Promise<unknown>) => void };
