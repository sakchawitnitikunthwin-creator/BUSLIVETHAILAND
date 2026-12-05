"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Runs a mutation with explicit pending / error state. A second call while one is in
 * flight is ignored, so a double tap can never submit twice.
 */
export function useAction<A extends unknown[]>(
  action: (...args: A) => Promise<unknown>,
  onSuccess?: () => void,
) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const busy = useRef(false);
  const latest = useRef({ action, onSuccess });
  latest.current = { action, onSuccess };

  const run = useCallback(async (...args: A): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await latest.current.action(...args);
      latest.current.onSuccess?.();
      return true;
    } catch (caught) {
      setError(caught);
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, []);
  const reset = useCallback(() => setError(null), []);
  return { run, pending, error, reset };
}
