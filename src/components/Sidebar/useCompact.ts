import { useEffect, useState } from 'react';

// Phone and tablet layout by screen width, not by device type: a narrowed desktop window or a
// tablet gets the drawer and the bottom bar too
export const COMPACT_QUERY = '(max-width: 1023.98px)';

const matches = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia(COMPACT_QUERY).matches;

export const useCompact = (): boolean => {
  const [compact, setCompact] = useState(matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia(COMPACT_QUERY);
    const onChange = () => setCompact(media.matches);
    onChange();
    // Safari before 14 only has addListener
    if (media.addEventListener) media.addEventListener('change', onChange);
    else media.addListener(onChange);
    return () => {
      if (media.removeEventListener) media.removeEventListener('change', onChange);
      else media.removeListener(onChange);
    };
  }, []);
  return compact;
};

// Small saved preferences (collapsed menu, closed groups); a blocked storage just forgets them
export const readPref = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
};
export const writePref = (key: string, value: unknown) => {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
};
