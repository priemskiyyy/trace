import { within } from "@testing-library/dom";

export const getDevtoolsHost = (container: ParentNode) => {
  const host = Array.from(container.querySelectorAll("div")).find(
    (element) => element.shadowRoot !== null,
  );

  const root = host?.shadowRoot?.firstElementChild;

  if (host === undefined || !(root instanceof HTMLElement)) {
    throw new Error("Expected the devtools host and the root in its shadow");
  }

  return { host, root, view: within(root) };
};
