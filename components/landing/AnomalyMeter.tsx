"use client";
/**
 * Anomaly meter from the Figma "analog meter" frame. The static dial is the
 * exported artwork (public/images/anomaly-meter.svg), so the design is not
 * redrawn. The needle, its shadow, the pivot and the reading are drawn on top
 * with the same coordinates as the Figma export (200 x 126, pivot at 100,103).
 *
 * The reading wanders between landingMeterConfig.minPercent and maxPercent.
 * Under reduced motion it holds a fixed value.
 */
import { useEffect, useRef } from "react";
import { landingMeterConfig as cfg } from "@/config/opening.config";
import {
  clampPercent,
  follow,
  formatReading,
  nextTarget,
  percentToNeedleDeg,
} from "@/lib/anomalyMeter";
import { useReducedMotionMode } from "@/lib/reducedMotion";

const PIVOT_X = 100;
const PIVOT_Y = 103;
const NEEDLE_LENGTH = 59;

export default function AnomalyMeter() {
  const reduced = useReducedMotionMode();
  const needleRef = useRef<SVGGElement>(null);
  const shadowRef = useRef<SVGGElement>(null);
  const readingRef = useRef<SVGTextElement>(null);

  useEffect(() => {
    const apply = (percent: number) => {
      const deg = percentToNeedleDeg(percent);
      const t = `rotate(${deg.toFixed(2)} ${PIVOT_X} ${PIVOT_Y})`;
      needleRef.current?.setAttribute("transform", t);
      shadowRef.current?.setAttribute("transform", t);
    };
    const setReading = (percent: number) => {
      if (readingRef.current) readingRef.current.textContent = formatReading(percent);
    };

    if (reduced) {
      apply(cfg.reducedMotionPercent);
      setReading(cfg.reducedMotionPercent);
      return;
    }

    let value = nextTarget(Math.random, cfg.minPercent, cfg.maxPercent);
    let target = value;
    let nextRetarget = 0;
    let lastReading = 0;
    let last = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      if (now >= nextRetarget) {
        target = nextTarget(Math.random, cfg.minPercent, cfg.maxPercent);
        nextRetarget =
          now + cfg.retargetMinMs + Math.random() * (cfg.retargetMaxMs - cfg.retargetMinMs);
      }
      value = follow(value, target, dt, cfg.followTimeMs);
      const shown = clampPercent(
        value + (Math.random() - 0.5) * 2 * cfg.jitterPercent,
        cfg.minPercent,
        cfg.maxPercent,
      );
      apply(shown);
      // The text changes about 6 times a second so the digits stay readable.
      if (now - lastReading > 160) {
        lastReading = now;
        setReading(shown);
      }
      raf = requestAnimationFrame(tick);
    };
    setReading(value);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  return (
    <div
      className="landing-meter"
      role="img"
      aria-label={`Anomaly meter, reading between ${cfg.minPercent} and ${cfg.maxPercent} percent`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="landing-meter-dial"
        src="/images/anomaly-meter.svg"
        alt=""
        width={200}
        height={126}
        loading="eager"
        decoding="async"
        draggable={false}
      />
      <svg
        className="landing-meter-live"
        width="200"
        height="126"
        viewBox="0 0 200 126"
        aria-hidden="true"
      >
        <text
          ref={readingRef}
          x="100"
          y="94"
          textAnchor="middle"
          fontSize="20"
          fill="#32382F"
          className="landing-meter-reading"
        >
          {formatReading(cfg.reducedMotionPercent)}
        </text>
        <g transform="translate(0.8 1)">
          <g ref={shadowRef}>
            <line
              x1={PIVOT_X}
              y1={PIVOT_Y}
              x2={PIVOT_X - NEEDLE_LENGTH}
              y2={PIVOT_Y}
              stroke="#B4AD95"
              strokeWidth="2"
            />
          </g>
        </g>
        <g ref={needleRef}>
          <line
            x1={PIVOT_X}
            y1={PIVOT_Y}
            x2={PIVOT_X - NEEDLE_LENGTH}
            y2={PIVOT_Y}
            stroke="#9C3F2D"
            strokeWidth="1.5"
          />
        </g>
        <circle cx={PIVOT_X} cy={PIVOT_Y} r="3.2" fill="#32382F" />
        <circle cx={PIVOT_X} cy={PIVOT_Y} r="1.2" fill="#E8E1CB" />
      </svg>
    </div>
  );
}