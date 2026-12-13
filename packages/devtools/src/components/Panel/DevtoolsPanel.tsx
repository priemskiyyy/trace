import type { TraceSnapshot } from "@priemskiyyy/trace";

import { PanelBody } from "src/components/Panel/PanelBody";
import { PanelControls } from "src/components/Panel/PanelControls";
import { PanelHeader } from "src/components/Panel/PanelHeader";
import { ResizeHandle } from "src/components/Panel/ResizeHandle";
import { useAutoFocus } from "src/hooks/useAutoFocus";
import type { PanelPosition } from "src/types/internal/PanelPosition";
import type { RecordedEvent } from "src/types/internal/RecordedEvent";
import { assertUnreachable } from "src/utils/assertUnreachable";

const getPanelSize = (position: PanelPosition, size: number) => {
  if (position === "bottom") {
    return { height: `${size}px` };
  }

  if (position === "right") {
    return { width: `${size}px` };
  }

  return assertUnreachable(position);
};

type DevtoolsPanelProps = {
  snapshot: TraceSnapshot;
  events: RecordedEvent[];
  isPaused: boolean;
  showValues: boolean;
  autoFocus: boolean;
  position: PanelPosition;
  size: number;
  onSizeChange: (size: number) => void;
  onDock: () => void;
  onTogglePause: () => void;
  onShowValuesChange: (showValues: boolean) => void;
  onClear: () => void;
  onClose: () => void;
};

export const DevtoolsPanel = (props: DevtoolsPanelProps) => {
  const focusOnMount = useAutoFocus(props.autoFocus);

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") {
      return;
    }

    event.stopPropagation();
    props.onClose();
  };

  return (
    <aside
      ref={focusOnMount}
      tabIndex={-1}
      class="panel"
      data-position={props.position}
      aria-label="Trace devtools"
      style={getPanelSize(props.position, props.size)}
      onKeyDown={handleKeyDown}
    >
      <ResizeHandle
        position={props.position}
        size={props.size}
        onSizeChange={(size) => props.onSizeChange(size)}
      />
      <PanelHeader snapshot={props.snapshot}>
        <PanelControls
          position={props.position}
          onDock={() => props.onDock()}
          onClose={() => props.onClose()}
        />
      </PanelHeader>
      <PanelBody
        destinations={props.snapshot.destinations}
        events={props.events}
        isPaused={props.isPaused}
        showValues={props.showValues}
        onTogglePause={() => props.onTogglePause()}
        onShowValuesChange={(showValues) =>
          props.onShowValuesChange(showValues)
        }
        onClear={() => props.onClear()}
      />
    </aside>
  );
};
