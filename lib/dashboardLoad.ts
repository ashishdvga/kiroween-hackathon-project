/**
 * Everything the dashboard needs before it can be shown: the opening assets
 * and the dashboard code. Started once (on the landing page) and shared, so
 * the preloader only waits on the same promise. It never rejects: a failed
 * asset still settles (REQ-1.6).
 *
 * When the dashboard becomes its own /dashboard route, load or prefetch that
 * route here.
 */
import { buildManifest, loadAssets } from "@/lib/assetLoader";

let pending: Promise<void> | null = null;

export function startDashboardLoad(): Promise<void> {
  if (!pending) {
    pending = Promise.all([
      loadAssets(buildManifest(), () => {}).catch(() => undefined),
      import("@/components/dashboard/DashboardShell").catch(() => undefined),
      // The globe (three.js) loads while the counter runs, so the dashboard has it at once.
      import("@/components/dashboard/Globe").catch(() => undefined),
    ]).then(() => undefined);
  }
  return pending;
}