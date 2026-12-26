// Svelte declares its components itself, until the tools for TypeScript 7 have run once: they take that declaration out of what is installed.
declare module "*.svelte" {
  import type { Component } from "svelte";

  const component: Component<Record<string, unknown>>;

  export default component;
}
