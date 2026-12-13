import { DestinationList } from "src/components/Destinations/DestinationList";
import { Timeline } from "src/components/Timeline/Timeline";
import { useEventFilters } from "src/hooks/useEventFilters";
import type { ObservedDestination } from "src/types/internal/ObservedDestination";
import type { RecordedEvent } from "src/types/internal/RecordedEvent";

type PanelBodyProps = {
  destinations: ObservedDestination[];
  events: RecordedEvent[];
  isPaused: boolean;
  showValues: boolean;
  onTogglePause: () => void;
  onShowValuesChange: (showValues: boolean) => void;
  onClear: () => void;
};

export const PanelBody = (props: PanelBodyProps) => {
  const filters = useEventFilters(() => props.events);

  return (
    <div class="body">
      <DestinationList
        destinations={props.destinations}
        selected={filters.filters().destination}
        onSelect={(destination) => filters.update({ destination })}
      />
      <div class="main">
        <Timeline
          events={props.events}
          isPaused={props.isPaused}
          showValues={props.showValues}
          filters={filters}
          onTogglePause={() => props.onTogglePause()}
          onShowValuesChange={(showValues) =>
            props.onShowValuesChange(showValues)
          }
          onClear={() => props.onClear()}
        >
          <Timeline.Toolbar />
          <Timeline.Kinds />
          <Timeline.Rows emptyState={<Timeline.Empty />} />
        </Timeline>
      </div>
    </div>
  );
};
