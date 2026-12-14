import type { EventDefinition } from "@priemskiyyy/trace";

type CheckoutStartedProperties = {
  cart: { id: string };
  value: number;
  currency: "EUR" | "USD";
};

/** The Boutique tracking plan, with the events a skill tracks beyond it. */
export declare const events: {
  "App Opened": EventDefinition<undefined, Record<string, never>>;
  "Checkout Started": EventDefinition<
    CheckoutStartedProperties,
    CheckoutStartedProperties
  >;
  "Search Performed": EventDefinition<{ query: string }, { query: string }>;
  "Screen Viewed": EventDefinition<{ path: string }, { path: string }>;
  "Plan Changed": EventDefinition<
    { $set: { plan: string } },
    { $set: { plan: string } }
  >;
};
