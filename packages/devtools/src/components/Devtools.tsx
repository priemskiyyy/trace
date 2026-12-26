import { createEffect, createMemo, createSignal, untrack } from "solid-js";
import type { Accessor } from "solid-js";
import { Launcher } from "src/components/Launcher";
import { DevtoolsPanel } from "src/components/Panel/DevtoolsPanel";
import { useObservableValue } from "src/hooks/useObservableValue";
import { useRecording } from "src/hooks/useRecording";
import { useStoredValue } from "src/hooks/useStoredValue";
import { styles } from "src/styles";
import type { DevtoolsAction } from "src/types/internal/DevtoolsAction";
import type { ObservedTrace } from "src/types/internal/ObservedTrace";
import type { PanelPosition } from "src/types/internal/PanelPosition";
import { assertUnreachable } from "src/utils/assertUnreachable";
import { PREFERENCES_KEY } from "src/utils/constants/preferences";
import { devtoolsReducer } from "src/utils/devtoolsReducer";
import type { EventLog } from "src/utils/EventLog";
import { initialDevtoolsState } from "src/utils/initialDevtoolsState";
import { parsePreferences } from "src/utils/parsePreferences";

const DEFAULT_SIZE = { bottom: 420, right: 520 } satisfies Record<
  PanelPosition,
  number
>;

type DevtoolsProps = {
  trace: Accessor<ObservedTrace>;
  maxEvents: Accessor<number>;
  initialIsOpen: boolean;
  log: EventLog;
};

export const Devtools = (props: DevtoolsProps) => {
  const [preferences, setPreferences] = useStoredValue(
    PREFERENCES_KEY,
    parsePreferences,
    {},
  );

  const [state, setState] = createSignal(
    initialDevtoolsState(
      preferences().isOpen ?? props.initialIsOpen,
      props.log.seen(),
    ),
  );

  const snapshot = useObservableValue(() => props.trace().diagnostics);
  const events = useObservableValue(() => props.log);
  const panel = createMemo(() => state().panel);
  const isPaused = createMemo(() => state().isPaused);
  const position = createMemo(() => preferences().position ?? "bottom");
  const showValues = createMemo(() => preferences().showValues ?? false);

  const size = createMemo(() => {
    const { height, width } = preferences();
    const current = position();

    if (current === "bottom") {
      return height ?? DEFAULT_SIZE.bottom;
    }

    if (current === "right") {
      return width ?? DEFAULT_SIZE.right;
    }

    return assertUnreachable(current);
  });

  const hasUnseenError = createMemo(() => {
    const current = panel();

    if (current.state !== "CLOSED") {
      return false;
    }

    // Read for its changes. The row of the error itself may be pushed out before anybody looks.
    events();

    return props.log.latestError() > current.closedAfter;
  });

  const dispatch = (action: DevtoolsAction) => {
    setState((current) => devtoolsReducer(current, action));
  };

  const handleSizeChange = (next: number) => {
    const current = position();

    if (current === "bottom") {
      setPreferences({ ...preferences(), height: next });

      return;
    }

    if (current === "right") {
      setPreferences({ ...preferences(), width: next });

      return;
    }

    assertUnreachable(current);
  };

  const handleDock = () => {
    const current = position();

    if (current === "bottom") {
      setPreferences({ ...preferences(), position: "right" });

      return;
    }

    if (current === "right") {
      setPreferences({ ...preferences(), position: "bottom" });

      return;
    }

    assertUnreachable(current);
  };

  const handleShowValuesChange = (next: boolean) => {
    setPreferences({ ...preferences(), showValues: next });
  };

  const handleClose = () => {
    props.log.look();
    dispatch({ kind: "CLOSE", after: props.log.seen() });
  };

  useRecording({
    trace: props.trace,
    maxEvents: props.maxEvents,
    log: props.log,
    isPaused,
  });

  // Only the panel state is tracked here; reading the preferences would re-run this on its own write.
  createEffect(() => {
    const isOpen = panel().state === "OPEN";

    setPreferences({ ...untrack(preferences), isOpen });
  });

  return (
    <div class="root" data-trace-devtools="">
      <style>{styles}</style>
      {(() => {
        const current = panel();

        if (current.state === "OPEN") {
          return (
            <DevtoolsPanel
              snapshot={snapshot()}
              events={events()}
              isPaused={isPaused()}
              showValues={showValues()}
              autoFocus={current.autoFocus}
              position={position()}
              size={size()}
              onSizeChange={handleSizeChange}
              onDock={handleDock}
              onTogglePause={() => dispatch({ kind: "TOGGLE_PAUSE" })}
              onShowValuesChange={handleShowValuesChange}
              onClear={props.log.clear}
              onClose={handleClose}
            />
          );
        }

        if (current.state === "CLOSED") {
          return (
            <Launcher
              status={snapshot().status}
              hasUnseenError={hasUnseenError()}
              autoFocus={current.autoFocus}
              onOpen={() => dispatch({ kind: "OPEN" })}
            />
          );
        }

        return assertUnreachable(current);
      })()}
    </div>
  );
};
