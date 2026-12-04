"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The four states every async surface must distinguish:
 *   loading  -> render a skeleton shaped like the content
 *   error    -> render an error state with retry (never a stuck skeleton)
 *   success  -> render content, or an empty state when there is nothing
 * plus background refetch: `isRefreshing` / `refreshError` while the last good data stays
 * on screen.
 */
export type AsyncState<T> =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | {
      status: "success";
      data: T;
      isRefreshing: boolean;
      refreshError: unknown | null;
      loadedAt: Date;
    };

export interface UseAsyncOptions {
  /** Re-run in the background on this interval (paused while the tab is hidden). */
  refreshIntervalMs?: number;
  /** When false nothing is fetched and the state stays "loading". */
  enabled?: boolean;
}

export function useAsync<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
  options: UseAsyncOptions = {},
): { state: AsyncState<T>; retry: () => void } {
  const { refreshIntervalMs, enabled = true } = options;
  const [state, setState] = useState<AsyncState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let disposed = false;
    let inFlight = false;

    const run = async (background: boolean) => {
      if (inFlight) return;
      inFlight = true;
      if (background) {
        setState((prev) => (prev.status === "success" ? { ...prev, isRefreshing: true } : prev));
      } else {
        setState({ status: "loading" });
      }
      try {
        const data = await fetcherRef.current(controller.signal);
        if (disposed) return;
        setState({
          status: "success",
          data,
          isRefreshing: false,
          refreshError: null,
          loadedAt: new Date(),
        });
      } catch (error) {
        if (disposed) return;
        setState((prev) =>
          background && prev.status === "success"
            ? { ...prev, isRefreshing: false, refreshError: error }
            : { status: "error", error },
        );
      } finally {
        inFlight = false;
      }
    };

    void run(false);
    const timer = refreshIntervalMs
      ? setInterval(() => {
          if (document.visibilityState === "visible") void run(true);
        }, refreshIntervalMs)
      : undefined;

    return () => {
      disposed = true;
      controller.abort();
      if (timer) clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt, enabled, refreshIntervalMs]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, retry };
}

/** Debounces a fast-changing value (e.g. search text). */
export function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
