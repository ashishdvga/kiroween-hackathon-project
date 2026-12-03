"use client";
/**
 * Place overlay (REQ-14), from the Figma "overlay/panel" frame. Opens when a
 * light on the globe is clicked. Esc, the close button or a click outside
 * closes it. Focus moves into the dialog and returns to where it was.
 */
import { useEffect, useRef, useState } from "react";
import settings from "@/content/settings.json";
import { chipColour, openColour } from "@/lib/chipColors";
import { fileNumber, formatCoordinates } from "@/lib/liveData";
import type { Place } from "@/lib/places";

const o = settings.dashboard.overlay;

export default function PlaceOverlay({ place, index, onClose }: { place: Place; index: number; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [cover, setCover] = useState(0);
  const [credits, setCredits] = useState(false);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const items = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>("button, a[href], [tabindex]:not([tabindex='-1'])"),
      ).filter((el) => !el.hasAttribute("disabled"));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [onClose]);

  const images = place.images;
  const main = images[cover];
  const others = images.map((img, i) => ({ img, i })).filter(({ i }) => i !== cover);
  const open = openColour(place.openToVisitors);
  const place3 = [place.city, place.region, place.country].filter(Boolean).join(" · ").toUpperCase();

  return (
    <div className="ov-backdrop" onClick={onClose}>
      <div
        ref={panelRef}
        className="ov-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ov-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="ov-header">
          <span className="ov-file">{fileNumber(index)}</span>
          <span className="ov-header-actions">
            <span className="ov-esc">{o.esc}</span>
            <button ref={closeRef} type="button" className="ov-close" onClick={onClose}>
              <span>{o.close}</span>
            </button>
          </span>
        </header>
        <div className="ov-rule" />
        <div className="ov-scroll">
          <div className="ov-title-block">
            <h2 id="ov-title" className="ov-title">{place.name}</h2>
            <div className="ov-title-meta">
              <div>{place3}</div>
              <div>{formatCoordinates(place.lat, place.lng)}</div>
              <div className="ov-tags">
                {place.chips.map((chip) => {
                  const c = chipColour(chip);
                  return (
                    <span key={chip} className="ov-tag" style={{ background: c.bg, color: c.fg, borderColor: c.fg }}>
                      {chip}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="ov-rule" />
          <div className="ov-body">
            <div className="ov-gallery">
              <div className="ov-cover">
                {main ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={main.src} alt={main.alt} />
                ) : (
                  <span>no image</span>
                )}
              </div>
              {main && (
                <p className="ov-credit">
                  Photo: {main.credit} · {main.licence}
                </p>
              )}
              <div className="ov-thumbs">
                {others.map(({ img, i }) => (
                  <button key={img.src} type="button" className="ov-thumb" onClick={() => setCover(i)} aria-label={`Show image ${i + 1}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.src} alt="" />
                  </button>
                ))}
              </div>
            </div>
            <div className="ov-record">
              <div className="ov-label">{o.account}</div>
              <p className="ov-account">{place.legend}</p>
              <dl className="ov-facts">
                <dt>{o.type}</dt><dd>{place.type ? place.type.charAt(0).toUpperCase() + place.type.slice(1) : ""}</dd>
                <dt>{o.era}</dt><dd>{place.era}</dd>
                <dt>{o.reported}</dt><dd>{place.phenomena.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(", ")}</dd>
                {place.namedFigure && (<><dt>{o.namedFigure}</dt><dd>{place.namedFigure}</dd></>)}
              </dl>
              <div className="ov-visiting">
                <span className="ov-tag" style={{ background: open.bg, color: open.fg, borderColor: open.fg }}>
                  {o.open[place.openToVisitors as keyof typeof o.open] ?? o.open.no}
                </span>
                <p>{place.visiting}</p>
              </div>
              <div className="ov-label">{o.sources}</div>
              <ul className="ov-sources">
                {place.sources.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a>
                  </li>
                ))}
              </ul>
              {credits && (
                <ul className="ov-credits">
                  {images.map((img) => (
                    <li key={img.src}>
                      {img.credit} · {img.licence} ·{" "}
                      <a href={img.sourceUrl} target="_blank" rel="noopener noreferrer">source</a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
        <div className="ov-rule" />
        <footer className="ov-footer">
          <span>{o.disclaimer}</span>
          <button type="button" className="ov-link" onClick={() => setCredits((v) => !v)} aria-expanded={credits}>
            {o.imageCredits}
          </button>
        </footer>
      </div>
    </div>
  );
}