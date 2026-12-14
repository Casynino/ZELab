import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import App from './App';
import { AuthProvider } from '@/context/AuthContext';
import { queryClient } from '@/lib/queryClient';
import { watchForNewVersion } from '@/lib/version';
import { tokenStore } from '@/lib/api';
import { pages, pageFor, roleFromToken } from '@/lib/pages';
import { shouldReloadForChunk } from '@/lib/chunkLoader';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { installBackToClose } from '@/lib/backToClose';
import { installScrollMemory } from '@/lib/scrollMemory';
import { endBoot } from '@/lib/boot';
// The sign-in page's own styles stay in the main stylesheet, ahead of
// index.css, exactly where they sat before those pages became files of their
// own — a style that arrived later would win ties it used to lose.
import './pages/login.css';
import './index.css';

// Every deploy renames the hashed chunks. A tab left open across one will ask
// for a chunk that no longer exists the moment it opens a page whose file is
// not here yet, and the request fails. Reloading pulls a fresh index.html
// naming the new chunks. Guarded by a session flag so a chunk that is genuinely
// unfetchable — offline, or a stale entry cached under its old URL — fails
// visibly instead of reloading forever. A file fetched only AHEAD of a click
// (lib/pages.js) is not worth a reload: it is dropped, and the real open asks
// again. Nor is a file that failed with no signal: a reload then only swaps the
// app for the browser's own "No internet" page and loses what was typed; the
// page's "couldn't load" card shows instead (audit pwa-brand-load-3). The rules:
// shouldReloadForChunk in lib/chunkLoader.js.
window.addEventListener('vite:preloadError', (event) => {
  let attempted = false;
  try { attempted = !!sessionStorage.getItem('chunkReloadAttempted'); } catch { /* storage blocked */ }
  if (!shouldReloadForChunk({ aheadOnly: pages.aheadOnly(), online: navigator.onLine !== false, attempted })) return;
  try { sessionStorage.setItem('chunkReloadAttempted', '1'); } catch { return; /* cannot guard a loop: do not reload */ }
  event.preventDefault();
  window.location.reload();
});
// The flag is cleared a while after the app has loaded, so a later deploy can
// reload it again — not at once: with every page a file of its own, the page
// that failed is opened again right after the reload, and a file still failing
// then must show the "couldn't load" card instead of reloading in a loop.
window.addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('chunkReloadAttempted'), 15000));

// Back closes the window on top instead of leaving the page, and the app keeps each page's scroll place
// itself. Both before the router starts: the entry needs its own key before the router reads it
// (lib/scrollMemory.js), and the router's history listener has to come after ours (lib/backToClose.js).
installScrollMemory();
installBackToClose();

// Start this address's page file now, alongside the session check, instead of
// after it. The role in the stored token only picks WHICH file (the owner's
// home or a rep's); the session check and the server still decide everything.
// (Not the chart library: at 1.5 Mbit/s its 89 KB would hold up the session
// check itself. The home charts fetch it once the figures are in.)
try {
  pages.load(pageFor(window.location.pathname, roleFromToken(tokenStore.get())), { ahead: true }).catch(() => {});
} catch {
  /* storage blocked: the page file simply loads when the page opens */
}

watchForNewVersion();

// The sign-in page lifts the first screen off as soon as it is drawn (lib/boot.js). If anything else is what the
// app has to show, it must not stay hidden behind it.
setTimeout(() => { if (document.getElementById('boot') && document.documentElement.classList.contains('booting')) endBoot(); }, 15_000);

/* The service worker that lets a phone install the app and run it full screen,
   with no address bar, and keeps the front page on the phone so the installed
   app opens at once. No answer is ever kept — see client/public/sw.js. A browser
   without service workers, or a page opened over plain http on a LAN address,
   simply skips this; the iPhone route does not need it at all. */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* nothing to do: the app works exactly as before, it just cannot be
         installed from this browser's menu. */
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          {/* The last net: an error outside any page shows "Something went wrong — Reload" instead of a
              black screen (audit pwa-brand-load-1). Pages have their own (components/LazyPage.jsx). */}
          <AppErrorBoundary>
            <App />
          </AppErrorBoundary>
          {/* Every toast in this app was the library's default white card on a
              near-black page — a bright slab that arrived, took the eye off
              whatever it interrupted, and matched nothing around it. These are
              the app's own surface, border and text tokens, so a toast now
              looks like it belongs to the screen it lands on. */}
          <Toaster
            position="top-center"
            /* 16px from every edge, as the library does — plus whatever the
               phone keeps for its clock, camera and home bar. Without it a toast
               opened UNDER the status bar of the installed app. */
            containerStyle={{
              top: 'calc(env(safe-area-inset-top, 0px) + 16px)',
              right: 'calc(env(safe-area-inset-right, 0px) + 16px)',
              bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)',
              left: 'calc(env(safe-area-inset-left, 0px) + 16px)',
            }}
            /* Nino, 11 Nov 2026: "these toasts are not nice — make them premium", then "no need for that
               shape — make them visible and well designed". A clear, solid card at the top centre: no pill,
               no glass, no outline — a deep surface that stands off any page by its shadow, 14px words,
               a small icon. The words are kept short where they are set. */
            toastOptions={{
              duration: 3000,
              className: 'zl-toast',
              style: {
                fontSize: '14px',
                fontWeight: 500,
                lineHeight: 1.35,
                padding: '10px 16px 10px 12px',
                maxWidth: 'min(92vw, 380px)',
                borderRadius: '14px',
                background: '#1f1f23',
                color: '#ffffff',
                border: 'none',
                boxShadow: '0 18px 40px -12px rgba(0,0,0,0.9), 0 2px 6px rgba(0,0,0,0.5)',
              },
              success: { iconTheme: { primary: '#34d399', secondary: '#18181b' } },
              error: { iconTheme: { primary: '#fb7185', secondary: '#18181b' } },
            }}
          />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
