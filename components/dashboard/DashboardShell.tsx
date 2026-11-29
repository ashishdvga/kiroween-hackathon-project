import type { ReactNode } from "react";
import { phaseClassName, type PhaseState } from "@/lib/phaseMachine";

/**
 * Minimal dashboard shell that the CTA click cuts to.
 *
 * Presentational only. The parent owns the phase reducer and passes its state
 * in, so the shell cannot start or restart the Opening_Timer (REQ-4.6).
 * - `warm` after CTA activation (REQ-4.6, REQ-5.6)
 * - `beige` for the same-Visit reload route, timer stopped (REQ-3.7)
 *
 * The globe and meter areas are empty placeholders for later specs.
 * Colours come from the phase class on the root (REQ-34.4).
 */
export interface DashboardShellProps {
  state: PhaseState;
  /** Optional slots that later specs fill in. */
  globe?: ReactNode;
  meter?: ReactNode;
}

export function DashboardShell({ state, globe, meter }: DashboardShellProps) {
  return (
    <div
      className={`${phaseClassName(state.phase)} flex min-h-screen flex-col`}
      style={{ background: "var(--bg)", color: "var(--fg)" }}
      data-phase={state.phase}
      data-timer={state.timer.status}
    >
      <main className="flex flex-1 flex-col gap-4 p-4">
        <section
          aria-label="Globe"
          data-testid="globe-placeholder"
          className="flex-1"
          style={{ background: "var(--surface)" }}
        >
          {globe}
        </section>
        <section
          aria-label="Meter"
          data-testid="meter-placeholder"
          className="tabular min-h-16"
          style={{ background: "var(--surface)" }}
        >
          {meter}
        </section>
      </main>
    </div>
  );
}

export default DashboardShell;
