import type { EventDefinition } from "@priemskiyyy/trace";

type CheckoutStartedProperties = {
  cart: { id: string };
  value: number;
  currency: "EUR" | "USD";
};

/** The tracking plan the skill maps to GA4 events, one entry per event. */
export declare const events: {
  "App Opened": EventDefinition<undefined, Record<string, never>>;
  "Checkout Started": EventDefinition<
    CheckoutStartedProperties,
    CheckoutStartedProperties
  >;
  "Search Performed": EventDefinition<{ query: string }, { query: string }>;
  "Page Viewed": EventDefinition<{ url: string }, { url: string }>;
};
