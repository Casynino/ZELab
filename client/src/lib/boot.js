/*
  THE HAND-OVER from the sign-in screen inside index.html (#boot) to the app's own.

  The first paint already shows the moving scene, the logo and the Log in button. When the app's sign-in page has
  been drawn underneath, in the same places, the first one is lifted off — in one step, so nothing moves.
  Whatever else the app has to say instead (an error, "couldn't load") lifts it off too, or it would be hidden.
*/

/** Take the first screen away. Answers true when its Log in button was already pressed. */
export function endBoot() {
  if (typeof document === 'undefined') return false;
  document.documentElement.classList.remove('booting');
  document.getElementById('boot')?.remove();
  const pressed = window.__wantsIn === true;
  window.__wantsIn = false;
  return pressed;
}

/** The moving scene (src/scene/engine.js), or a stand-in where the page came without it. */
export const scene = () => window.__scene || { start() {}, stop() {}, failed: true };

/** The logo the first screen carries in the page itself: the sign-in page shows the same one, without asking for it. */
export const LOGO = (typeof document !== 'undefined' && document.querySelector('#boot .si-logo')?.src) || '/brand/zelab-dark.svg';
