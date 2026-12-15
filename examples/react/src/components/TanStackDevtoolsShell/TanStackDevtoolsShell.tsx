import { traceDevtoolsPlugin } from "@priemskiyyy/trace-devtools/react";
import { useTrace } from "@priemskiyyy/trace-react";
import { TanStackDevtools } from "@tanstack/react-devtools";
import type React from "react";

export const TanStackDevtoolsShell: React.FunctionComponent = () => {
  const trace = useTrace();

  // The Trace launcher holds the bottom-right corner, so the TanStack trigger sits higher in the same right gutter.
  return (
    <TanStackDevtools
      plugins={[traceDevtoolsPlugin({ trace })]}
      config={{ triggerMode: "fixed", position: "middle-right" }}
    />
  );
};
