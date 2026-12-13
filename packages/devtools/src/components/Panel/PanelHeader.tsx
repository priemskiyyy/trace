import type { TraceSnapshot } from "@priemskiyyy/trace";
import { Show } from "solid-js";
import type { ParentProps } from "solid-js";

import { TraceIcon } from "src/components/TraceIcon";
import { formatConsent } from "src/formatting/formatConsent";
import { formatCounters } from "src/formatting/formatCounters";

type PanelHeaderProps = ParentProps<{
  snapshot: TraceSnapshot;
}>;

export const PanelHeader = (props: PanelHeaderProps) => (
  <header class="header">
    <TraceIcon />
    <strong>Trace</strong>
    <span class="status" data-state={props.snapshot.status.state}>
      <span class="dot" data-state={props.snapshot.status.state} />
      {props.snapshot.status.state}
    </span>
    <code
      class="counters"
      title="Identity generation, the user, and receipts still pending"
    >
      {formatCounters(props.snapshot)}
    </code>
    <Show when={formatConsent(props.snapshot.consent)}>
      {(consent) => (
        <code class="consent" title="The consent decision for each purpose">
          {consent()}
        </code>
      )}
    </Show>
    {props.children}
  </header>
);
