import { useEffect, useState } from 'react';

/**
 * Delays propagating rapid value changes (e.g. search inputs) until `delayMs` elapses.
 * Initial value is returned immediately on first mount so initial fetches do not wait.
 */
export function useDebounce<T>(value: T, delayMs = 250): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedValue(value);
    }, delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [value, delayMs]);

  return debouncedValue;
}
