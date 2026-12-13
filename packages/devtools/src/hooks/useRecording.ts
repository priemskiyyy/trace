import { createEffect, onCleanup } from "solid-js";
import type { Accessor } from "solid-js";

import type { ObservedTrace } from "src/types/internal/ObservedTrace";
import type { EventLog } from "src/utils/EventLog";

type RecordingOptions = {
  trace: Accessor<ObservedTrace>;
  maxEvents: Accessor<number>;
  log: EventLog;
  isPaused: Accessor<boolean>;
};

export const useRecording = (options: RecordingOptions) => {
  createEffect(() => {
    options.log.setLimit(options.maxEvents());
  });

  createEffect(() => {
    if (options.isPaused()) {
      return;
    }

    const trace = options.trace();

    onCleanup(trace.diagnostics.events.subscribe(options.log.add));
    onCleanup(trace.events.subscribe(options.log.accept));
  });
};
