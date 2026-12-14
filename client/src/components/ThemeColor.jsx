import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * The colour a phone paints its own bars with — the browser's bar at the top,
 * Android's status bar, the installed app's strip — kept equal to the page
 * behind them, so the app reads as one full screen instead of a page boxed
 * inside a browser.
 *
 * One colour everywhere, sign-in included: the scene there fades into it at both
 * ends (.si-edge in index.html). Keep it in step with html's background,
 * .status-strip and the manifest. (Ported from Target Express's
 * components/theme-color.tsx.)
 */
export const BAR = '#0a0a0b';

export default function ThemeColor() {
  const { pathname } = useLocation();

  useEffect(() => {
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length) {
      metas.forEach((m) => {
        m.setAttribute('content', BAR);
        // A media-scoped theme-color would hand the choice back to the phone's
        // own light/dark setting; this app is dark whatever the phone is.
        m.removeAttribute('media');
      });
      return;
    }
    const m = document.createElement('meta');
    m.name = 'theme-color';
    m.content = BAR;
    document.head.appendChild(m);
  }, [pathname]);

  return null;
}
