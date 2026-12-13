import { createSignal } from "solid-js";
import type { Accessor } from "solid-js";

import { PanelBody } from "src/components/Panel/PanelBody";
import { PanelHeader } from "src/components/Panel/PanelHeader";
import { useObservableValue } from "src/hooks/useObservableValue";
import { useRecording } from "src/hooks/useRecording";
import { useStoredValue } from "src/hooks/useStoredValue";
import { embeddedStyles, styles } from "src/styles";
import type { ObservedTrace } from "src/types/internal/ObservedTrace";
import { PREFERENCES_KEY } from "src/utils/constants/preferences";
import type { EventLog } from "src/utils/EventLog";
import { parsePreferences } from "src/utils/parsePreferences";

type EmbeddedDevtoolsProps = {
  trace: Accessor<ObservedTrace>;
  maxEvents: Accessor<number>;
  log: EventLog;
};

export const EmbeddedDevtools = (props: EmbeddedDevtoolsProps) => {
  const [preferences, setPreferences] = useStoredValue(
    PREFERENCES_KEY,
    parsePreferences,
    {},
  );

  const [isPaused, setIsPaused] = createSignal(false);
  const snapshot = useObservableValue(() => props.trace().diagnostics);
  const events = useObservableValue(() => props.log);

  const handleShowValuesChange = (showValues: boolean) => {
    setPreferences({ ...preferences(), showValues });
  };

  useRecording({
    trace: props.trace,
    maxEvents: props.maxEvents,
    log: props.log,
    isPaused,
  });

  return (
    <section class="embedded" aria-label="Trace devtools">
      <style>{`${styles}${embeddedStyles}`}</style>
      <PanelHeader snapshot={snapshot()} />
      <PanelBody
        destinations={snapshot().destinations}
        events={events()}
        isPaused={isPaused()}
        showValues={preferences().showValues ?? false}
        onTogglePause={() => setIsPaused((current) => !current)}
        onShowValuesChange={handleShowValuesChange}
        onClear={props.log.clear}
      />
    </section>
  );
};
