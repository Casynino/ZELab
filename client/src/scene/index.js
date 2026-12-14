// What vite.config.js puts inside index.html: the world, then the part that draws it (see engine.js).
import WORLD from './world.json';
import engine from './engine.js';

engine(WORLD);
// Signed out: moving from the first paint. Signed in: it waits, and the sign-in page starts it if it is ever opened.
if (document.documentElement.classList.contains('booting')) window.__scene.start();
