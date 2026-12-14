/** The signed-in account the application's backend reports. */
export declare const getSession: () => Promise<{
  userId: string | null;
  token: string;
}>;
