"use client";
/**
 * Live visitor count (REQ-31, REQ-33). Sends a heartbeat now and then every
 * heartbeatIntervalMs while the tab is visible. Any failure, timeout or
 * non-200 answer gives null, which the readout shows as a dash. A last-known
 * number is never shown as current.
 */
import { useEffect, useState } from "react";
import { liveDataConfig } from "@/config/opening.config";
import { nextPresenceDisplay } from "@/lib/liveData";

function newTabId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function usePresence(enabled = true): number | null {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const tabId = newTabId();
    let timer: ReturnType<typeof setInterval> | undefined;
    let alive = true;

    const beat = async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), liveDataConfig.requestTimeoutMs);
      try {
        const res = await fetch("/api/presence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tabId }),
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) throw new Error("unavailable");
        const data = (await res.json()) as { count?: unknown };
        if (alive) setCount(nextPresenceDisplay(typeof data.count === "number" ? data.count : null));
      } catch {
        if (alive) setCount(null);
      } finally {
        clearTimeout(timeout);
      }
    };

    const start = () => {
      void beat();
      timer = setInterval(() => void beat(), liveDataConfig.heartbeatIntervalMs);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = undefined;
    };
    const onVisibility = () => {
      stop();
      if (document.visibilityState === "visible") start();
    };
    const onLeave = () => {
      try {
        navigator.sendBeacon?.(
          "/api/presence",
          new Blob([JSON.stringify({ tabId, leave: true })], { type: "application/json" }),
        );
      } catch {
        // The 30 s window removes the tab anyway.
      }
    };

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onLeave);
    return () => {
      alive = false;
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onLeave);
    };
  }, [enabled]);

  return count;
}