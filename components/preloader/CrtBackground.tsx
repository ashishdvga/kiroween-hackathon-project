/**
 * Animated red CRT background for the Loading_Screen, ported from the
 * supplied video/preloader-background.html. Pure CSS (see the .crt-bg rules in
 * app/globals.css): raster lines, a left-to-right sweep, sync tears, grain and
 * a faint flicker. Decorative only. Animations stop in reduced-motion and
 * Calm mode through the data-reduced-motion attribute on .preloader-screen.
 */
export default function CrtBackground() {
  return (
    <div className="crt-bg" aria-hidden="true">
      <div className="crt-raster" />
      <div className="crt-sweep" />
      <div className="crt-tear" />
      <div className="crt-noise" />
      <div className="crt-flicker" />
      <div className="crt-edge-wear" />
    </div>
  );
}