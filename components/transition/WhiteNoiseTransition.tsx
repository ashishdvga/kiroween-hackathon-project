/**
 * Full-screen white noise (GIF). Shared by the landing-to-preloader and the
 * preloader-to-dashboard transitions. The sound is played by the caller
 * through the audio engine ("whiteNoise" layer).
 */
import { landingTransitionConfig } from "@/config/opening.config";

export default function WhiteNoiseTransition() {
  return (
    <div className="landing-transition" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={landingTransitionConfig.imageSrc}
        alt=""
        decoding="sync"
        draggable={false}
      />
    </div>
  );
}