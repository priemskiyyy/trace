import { vi } from "vitest";

/** Lets the TanStack Devtools shell mount in jsdom, which cannot measure its panes. */
export const prepareShell = () => {
  // The shell keeps its styles in the element that a browser finds as `window._goober`. Without it, it adds a `<style>`
  // for each class, which jsdom parses and role queries look through. In a `<template>` they cost nothing.
  vi.stubGlobal("_goober", document.createElement("template"));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
};
