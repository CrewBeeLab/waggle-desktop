import { useEffect, useState } from 'react';

export const compactWorkbenchQuery = '(max-width: 1180px)';

const matchesQuery = (query: string) => typeof window !== 'undefined' && window.matchMedia(query).matches;

export function useMediaQuery(query: string) {
  const [, setMatches] = useState(() => matchesQuery(query));

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(update);
    update();
    media.addEventListener('change', update);
    // Electron window bounds and CDP device metrics do not consistently emit
    // MediaQueryList.change or window.resize, but they do resize the document.
    window.addEventListener('resize', update);
    resizeObserver?.observe(document.documentElement);
    return () => {
      media.removeEventListener('change', update);
      window.removeEventListener('resize', update);
      resizeObserver?.disconnect();
    };
  }, [query]);

  // Always use the browser's current value during render. The state above is
  // only a render signal for the normal event paths; this prevents stale
  // layout when an Electron host changes metrics without dispatching them.
  return matchesQuery(query);
}
