import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Returns a callback whose identity never changes while always invoking the
 * latest closure. Memoized children compare props by identity, so passing a
 * fresh inline handler on every render defeats React.memo even when the
 * handler's behavior is unchanged. The ref is refreshed in a layout effect so
 * events fired after commit always see the current state.
 */
export function useStableCallback<T extends (...args: any[]) => any>(callback: T): T {
  const callbackRef = useRef(callback);
  useLayoutEffect(() => {
    callbackRef.current = callback;
  });
  return useCallback(((...args: Parameters<T>) => callbackRef.current(...args)) as T, []);
}
