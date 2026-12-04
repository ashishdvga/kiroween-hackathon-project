"use client";
/** Corner furniture of the dashboard, built from the Figma "Main Dashboard" frames. */
import settings from "@/content/settings.json";
import { meterAt, type MeterState } from "@/lib/meter";
import { useClock, useRolled } from "./hooks";
import ScrambleText from "./ScrambleText";

const d = settings.dashboard;

export function Logo() {
  return (
    <div className="d-logo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="d-logo-gate" src="/images/dashboard/logo-gate.png" alt={d.logoAlt} width={68} height={41} draggable={false} />
      <div className="d-logo-words">
        <div className="d-logo-name">{settings.siteName.toUpperCase()}</div>
      </div>
    </div>
  );
}

export function LiveReadouts({
  locations,
  users,
  scramble,
  reduced,
}: {
  locations: number;
  users: number | null;
  scramble: boolean;
  reduced: boolean;
}) {
  const rolledUsers = useRolled(users, reduced);
  const rolledLocations = useRolled(locations, reduced);
  return (
    <div className="d-panel d-readouts" aria-label="Live readouts">
      <div className="d-well">
        <span className="d-well-label"><ScrambleText text={d.locationsLabel} active={scramble} /></span>
        <span className="d-well-value tabular">
          <ScrambleText text={String(rolledLocations ?? 0)} active={scramble} />
        </span>
        <span className="d-live-dot" aria-hidden="true" />
      </div>
      <div className="d-well">
        <span className="d-well-label"><ScrambleText text={d.usersLabel} active={scramble} /></span>
        <span className="d-well-value tabular">
          <ScrambleText text={rolledUsers === null ? d.unavailable : String(rolledUsers)} active={scramble} />
        </span>
        <span className="d-live-dot" aria-hidden="true" />
      </div>
    </div>
  );
}

export function ClockPanel({ scramble }: { scramble: boolean }) {
  const text = useClock();
  return (
    <div className="d-panel d-clock" role="timer" aria-label="Local time">
      <div className="d-clock-glass tabular">
        <ScrambleText text={text} active={scramble} />
      </div>
    </div>
  );
}

const METER_LABEL: Record<MeterState, keyof typeof d.meter> = {
  detecting: "detecting",
  flushing: "flushing",
  losing: "failing",
  recovering: "restoring",
  stable: "flushed",
};

export function MeterPanel({ elapsedMs, scramble }: { elapsedMs: number; scramble: boolean }) {
  const reading = meterAt(elapsedMs);
  const label = d.meter[METER_LABEL[reading.state]];
  const pct = reading.percent;
  return (
    <div className="d-panel d-meter">
      <div className="d-meter-row">
        <span className="d-meter-label"><ScrambleText text={label} active={scramble} /></span>
        <span className="d-meter-pct tabular">
          <ScrambleText text={pct === null ? d.unavailable : `${pct}%`} active={scramble} />
        </span>
      </div>
      <div className="d-meter-track" aria-hidden="true">
        <div className="d-meter-fill" style={{ width: `${pct ?? 0}%` }} />
        <div className="d-meter-segments" />
      </div>
      {/* One announcement per state change, not per digit (REQ-28). */}
      <span className="sr-only" role="status" aria-live="polite">{label}</span>
    </div>
  );
}

export function Controls({
  soundOn,
  calm,
  locked,
  onSound,
  onCalm,
}: {
  soundOn: boolean;
  calm: boolean;
  /** True during the glitch phase: every dashboard control locks out, including Sound and Calm mode. */
  locked: boolean;
  onSound: () => void;
  onCalm: () => void;
}) {
  return (
    <div className="d-controls">
      <button type="button" className="d-btn" aria-pressed={soundOn} data-on={soundOn} disabled={locked} onClick={onSound}>
        {soundOn && <span className="d-btn-dot" aria-hidden="true" />}
        {soundOn ? d.soundOn : d.soundOff}
      </button>
      <button type="button" className="d-btn" aria-pressed={calm} data-on={calm} disabled={locked} onClick={onCalm}>
        {d.calmMode}
      </button>
    </div>
  );
}

/**
 * Zoom_In / Zoom_Out controls (REQ-109.3, REQ-109.11, REQ-109.12). For
 * visitors without a wheel or a touch gesture; disabled at the respective
 * zoom bound. Plain buttons, same focus-outline and button styling as the
 * rest of the dashboard controls (no new outline style).
 */
export function ZoomControls({
  atMin,
  atMax,
  locked,
  onZoomIn,
  onZoomOut,
}: {
  /** True when the globe is at Min_Zoom (default view; Zoom_Out has nothing left to do). */
  atMin: boolean;
  /** True when the globe is at Max_Zoom (closest in; Zoom_In has nothing left to do). */
  atMax: boolean;
  /** True during the glitch phase: the zoom controls lock out like every other control. */
  locked: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
}) {
  return (
    <div className="d-zoom" aria-label="Globe zoom">
      <button type="button" className="d-btn d-zoom-btn" onClick={onZoomOut} disabled={atMin || locked} aria-label="Zoom out">
        -
      </button>
      <button type="button" className="d-btn d-zoom-btn" onClick={onZoomIn} disabled={atMax || locked} aria-label="Zoom in">
        +
      </button>
    </div>
  );
}
