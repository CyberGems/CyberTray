import { useEffect, useRef } from 'react';

/**
 * Scheduling for the shelf telemetry: one deferred light and heavy fetch (the
 * open animation must not stutter) followed by periodic intervals. The
 * fetchers live in a ref, so a new identity on every render does not restart
 * the schedule; only the enabled flag and the timing restart it.
 */

export interface TelemetryTiming {
  lightDelayMs?: number;
  heavyDelayMs?: number;
  lightIntervalMs?: number;
  heavyIntervalMs?: number;
}

export const DEFAULT_TELEMETRY_TIMING: Required<TelemetryTiming> = {
  lightDelayMs: 1500,
  heavyDelayMs: 2500,
  lightIntervalMs: 5000,
  heavyIntervalMs: 60000,
};

export interface TelemetryFetchers {
  light: () => void | Promise<void>;
  heavy: () => void | Promise<void>;
}

export function useTelemetryPolling(
  enabled: boolean,
  fetchers: TelemetryFetchers,
  timing: TelemetryTiming = {},
): void {
  const fetchersRef = useRef(fetchers);
  fetchersRef.current = fetchers;
  const {
    lightDelayMs,
    heavyDelayMs,
    lightIntervalMs,
    heavyIntervalMs,
  } = { ...DEFAULT_TELEMETRY_TIMING, ...timing };

  useEffect(() => {
    if (!enabled) return;
    // Defer the initial calls to avoid stuttering during the open animation.
    const lightDelay = setTimeout(() => { void fetchersRef.current.light(); }, lightDelayMs);
    const heavyDelay = setTimeout(() => { void fetchersRef.current.heavy(); }, heavyDelayMs);
    // Poll light telemetry (RAM/CPU/uptime) and heavy telemetry (disks).
    const lightInterval = setInterval(() => { void fetchersRef.current.light(); }, lightIntervalMs);
    const heavyInterval = setInterval(() => { void fetchersRef.current.heavy(); }, heavyIntervalMs);

    return () => {
      clearTimeout(lightDelay);
      clearTimeout(heavyDelay);
      clearInterval(lightInterval);
      clearInterval(heavyInterval);
    };
  }, [enabled, lightDelayMs, heavyDelayMs, lightIntervalMs, heavyIntervalMs]);
}