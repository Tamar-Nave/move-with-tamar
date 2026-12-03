import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/**
 * The current time, as state: it moves forward when one of `times` arrives (for example the moment registration
 * opens) and when the app comes back to the front, and `onRefresh` is called then. Compare the screen's times
 * against this value, not against `new Date()`: the React Compiler keeps what was computed while rendering, so
 * a clock read during render goes stale. List in `times` every time the screen compares against.
 */
export function useNow(times: (string | null | undefined)[], onRefresh: () => void): number {
  const [now, setNow] = useState(() => Date.now());
  const refresh = useRef(onRefresh);
  useEffect(() => { refresh.current = onRefresh; });

  const upcoming = times.map((t) => (t ? Date.parse(t) : NaN)).filter((ms) => ms > now);
  const next = upcoming.length ? Math.min(...upcoming) : null;

  useEffect(() => {
    if (next === null) return;
    // Half a second late on purpose, so the server agrees that the time has come.
    const timer = setTimeout(() => {
      setNow(Date.now());
      refresh.current();
    }, Math.min(Math.max(next - Date.now(), 0) + 500, 2147483647));
    return () => clearTimeout(timer);
  }, [next, now]);

  // Phones pause timers in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setNow(Date.now());
      refresh.current();
    });
    return () => sub.remove();
  }, []);

  return now;
}
