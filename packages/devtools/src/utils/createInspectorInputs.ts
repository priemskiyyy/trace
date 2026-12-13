import { createSignal } from "solid-js";

import type { TraceDevtoolsOptions } from "src/types/TraceDevtoolsOptions";
import { DEFAULT_MAX_EVENTS } from "src/utils/constants/defaults";
import { EventLog } from "src/utils/EventLog";

export const createInspectorInputs = ({
  trace,
  maxEvents = DEFAULT_MAX_EVENTS,
}: Omit<TraceDevtoolsOptions, "initialIsOpen">) => {
  const [currentTrace, setTrace] = createSignal(trace);
  const [currentMaxEvents, setMaxEvents] = createSignal(maxEvents);

  return {
    trace: currentTrace,
    setTrace,
    maxEvents: currentMaxEvents,
    setMaxEvents,
    log: new EventLog(),
  };
};
