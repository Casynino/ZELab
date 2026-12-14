import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate, useLocation, Navigate } from 'react-router-dom';
import { CREATOR_URL } from '@/lib/brand';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Loader2, Eye, EyeOff, ArrowRight, ArrowUpRight, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Input } from '@/components/ui';
import { InstallButton } from '@/components/InstallApp';
import { RESTRICTED_KEY } from '@/lib/api';
import { endBoot, scene, LOGO } from '@/lib/boot';
import portraitPoster from '@/assets/scene/portrait-poster.webp';
import landscapePoster from '@/assets/scene/landscape-poster.webp';
import HowItWorksVideo from '@/components/HowItWorksVideo';
import { useBackToClose } from '@/lib/useBackToClose';
import './login.css';

/**
 * The sign-in screen.
 *
 * Nino, 9 Nov 2026, holding up Super Drive's: one full screen with the brand
 * on it, the product standing in it, and ONE button, so the scene is never
 * buried under a form. Pressing it opens the form as a pop-up. Since 10 Nov
 * that is true on a computer too — he did not like the words column and the
 * card beside it: "on the PC I should just see the log in, and when I tap it
 * I get a nice pop-up, just like on the phone".
 *
 * What used to be here was a tall marketing page: hero, four counters, four
 * perk cards, a credit line. On a phone that is four screens of scrolling
 * before the password field, and none of it is read twice.
 */

const schema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

/**
 * Ask the browser to keep this password (Nino, 10 Nov 2026: "make sure they
 * save their password, so next time they can log in fast").
 *
 * Browsers offer to save on their own when a form is submitted and goes away,
 * but a sign-in that never reloads the page — this one, a single-page app — is
 * the case where Chrome's guess fails, most of all when the person had pressed
 * the eye to look at what they typed (the box is then plain text). Chrome,
 * Edge and Samsung Internet (the phones reps carry) have a call for exactly
 * this; Safari and Firefox ignore it and use the form's own autocomplete
 * attributes, which are set on the fields below. The person still chooses:
 * the browser asks, it is never saved silently.
 */
function offerToSave(email, password, name) {
  try {
    if ('PasswordCredential' in window && navigator.credentials?.store) {
      navigator.credentials.store(new window.PasswordCredential({ id: email, password, name })).catch(() => {});
    }
  } catch { /* no password manager here: the form's own attributes still work */ }
}

/* A field on the glass card: 40px tall, a faint fill, a hairline, no red ring
   (the input's own 16px text is kept — below that an iPhone zooms the page). */
const FIELD = '!h-10 !rounded-xl !border-white/10 !bg-white/[0.06] !py-0 !shadow-none placeholder:text-white/25 focus:!border-white/30 focus:!ring-0';

/** The place of a line in the form's rise-in: each is a beat after the last. */
const stagger = (n) => ({ '--i': n });

// ── The mark ─────────────────────────────────────────────────────────────────

/**
 * The OFFICIAL ZELab logo (Nino's own vector file, 10 Nov 2026), in its version for a
 * dark page: his red, his black parts turned white. An SVG, so it is sharp at every
 * size and costs 9 KB. Cut from the PDF by docs/mockups/official_logo.py.
 */
function Mark({ logoRef }) {
  return <img ref={logoRef} className="si-logo" src={LOGO} alt="ZELab" width="678" height="264" />;
}

// ── The scene ────────────────────────────────────────────────────────────────

/* Nino, 10 Nov 2026: "I want the WHOLE page designed… a very animated,
   video-like, moving, realistic scene: show the map, show the road, show the
   bike… take Bongo Life as the example." So the page is one picture that
   moves: Hao Labs' own corner of Tanzania, rendered in 3D by
   docs/mockups/world.py — the Lab on the Dar coast with a lorry at the bay,
   the forklift and the people loading it, the port beside it with its crane
   and the ships coming and going, Kariakoo market with its arches and
   umbrellas and crowd (he sent three paintings of it), the city's streets,
   the road running inland with the lorries, daladalas and bikes on it, and
   the cargo plane overhead. No place names and no billboards — he found the
   pins forced and the brand must not be shouted; instead the products ride
   on the stock itself: OHIS, Civlily and Pepa cartons, master cartons and
   inner boxes, on the pallets, the forklift, the racking, in people's hands,
   on the bike, outside every depot and on the market stalls.

   Until 14 Dec 2026 it was a film. It had to arrive before it could move, and on a weak line it came late or
   never ("the pic delays, then a pic with no video, then the video"; "on a PC it is like a stuck picture").
   Nino: "no need to load, it should be part of the thing, moving all the time". So the page draws it now:
   src/scene, inside index.html itself, already moving at the first paint. This page only keeps it going, and
   stops it on the way in. */

// The still pictures, for the rare device whose browser cannot draw the scene.
const STILL = { portrait: portraitPoster, landscape: landscapePoster };

const UPRIGHT = '(orientation: portrait)';
const isUpright = () => window.matchMedia(UPRIGHT).matches;

/** Which way the screen is held, followed as it turns. */
function useUpright() {
  const [upright, setUpright] = useState(isUpright);
  useEffect(() => {
    const onTurn = () => setUpright(isUpright());
    window.addEventListener('resize', onTurn);
    return () => window.removeEventListener('resize', onTurn);
  }, []);
  return upright;
}

function Scene() {
  const [failed, setFailed] = useState(false);
  const still = STILL[useUpright() ? 'portrait' : 'landscape'];
  useLayoutEffect(() => {
    const s = scene();
    s.onfail = () => setFailed(true);
    s.start();
    setFailed(s.failed);
    return () => { s.onfail = null; s.stop(); };
  }, []);
  if (!failed) return null;
  return (
    <div className="ls" aria-hidden="true">
      <img src={still} alt="" width="1600" height="900" />
      <div className="ls-vignette" />
      <b className="si-edge" />
    </div>
  );
}

// ── The pop-up ───────────────────────────────────────────────────────────────

/**
 * The form must not cover the scene: the page shows one button, and pressing
 * it opens the card over a dimmed screen (Escape, the X, or a tap outside
 * closes it) — on a phone and on a computer alike.
 */
function Gate({ children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const [closing, setClosing] = useState(false);
  const timer = useRef(0);

  /* Closing is a short fade (160 ms), not a cut. The card stays mounted the
     whole time — the form, and what the browser has filled into it, must
     survive a close and an open. */
  const close = useCallback(() => {
    setClosing(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setOpen(false); setClosing(false); }, 160);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // A reason that arrives after the page is drawn (the session check on opening was refused) opens the card too.
  useEffect(() => { if (defaultOpen) setOpen(true); }, [defaultOpen]);
  // Phone/browser Back closes the card, like every other window, instead of leaving the site (navigation-1b).
  useBackToClose(open, close, { guard: false });

  /* Open the card AND put the cursor in the email box, in the same tap. That is
     what makes the phone offer the saved login straight away — the suggestion
     appears when a field is focused, so a card that opens with nothing selected
     makes the person tap again first (Nino, 10 Nov 2026: with a saved password,
     signing in "should just be easy, like normal"). It has to happen inside the
     tap: iOS only raises the keyboard, and the saved-login bar above it, for a
     focus made by the person's own touch — so the card is put on screen
     synchronously (flushSync) and focused before the tap is over. */
  const openGate = () => {
    window.clearTimeout(timer.current);
    setClosing(false);
    flushSync(() => setOpen(true));
    document.getElementById('login-email')?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  return (
    <>
      <button
        type="button"
        onClick={openGate}
        className="si-in"
      >
        {/* No pill, no glow (Nino, 10 Nov 2026, four times). The words and the
            arrow are ONE pair, centred as one, with one thin red line under
            the pair — not under the words alone, which left the arrow hanging
            outside it and the whole thing looking off-centre. */}
        <span>
          Log in
          <ArrowRight />
          <i aria-hidden="true" />
        </span>
      </button>

      {/* The way to the full-screen app, for a phone that has not installed
          it yet (owner, 9 Nov 2026 — taken off, then asked for back the same
          night: a rep arriving at the door should be able to get the app
          from here). The sheet also offers itself once after sign-in. Draws
          nothing on a computer or once the app is installed. */}
      <InstallButton
        render={(openSheet) => (
          <button type="button" onClick={openSheet} className="si-link">
            Get the full-screen app
          </button>
        )}
      />

      {/* The rep guide film: every step from log in to getting paid, about 50 seconds. Downloaded only when
          tapped. Same quiet style as the line above it. */}
      <HowItWorksVideo className="si-link" />

      <div
        onClick={(e) => e.target === e.currentTarget && close()}
        className={open
          ? `ls-gate fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0a0a0b]/30 p-5 pt-[max(calc(env(safe-area-inset-top)+3rem),21vh)] md:items-center md:pt-5${closing ? ' is-closing' : ''}`
          : 'hidden'}
      >
        <div className="ls-pop relative w-full max-w-[19.5rem]">
          {children}
          {open && (
            <button type="button" onClick={close} aria-label="Close"
              className="ls-card-x absolute right-0.5 top-0.5 z-10 grid h-11 w-11 cursor-pointer place-items-center rounded-full text-white/40 transition hover:bg-white/10 hover:text-white/80">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * Who built it — one quiet line to Nino's work.
 *
 * Nino, 9 Nov 2026, holding up the same line on the Vegas Luxury Hotel site:
 * "down there add Developed by Nino… when someone clicks he should get a full
 * page of my projects". On 10 Nov he changed the words: the line reads "The
 * Distribution Chain by Nino", not "Developed by Nino". Since 30 Nov 2026 it
 * opens his live portfolio (casynino.com) in a new tab; the old /nino page is gone.
 */
function Credit() {
  return (
    <a href={CREATOR_URL} target="_blank" rel="noopener noreferrer"
      className="si-by tap-phone group transition-colors hover:text-white">
      by <b className="transition-colors group-hover:!text-brand-500">Nino</b>
      <ArrowUpRight className="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
    </a>
  );
}

// ── The page ─────────────────────────────────────────────────────────────────

export default function Login() {
  const { login, isAuthenticated, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPwd, setShowPwd] = useState(false);
  const logo = useRef(null);
  const [pressed, setPressed] = useState(false); // Log in, pressed on the first screen before this page was here
  // The answer to the sign-in was lost on the way and it is being asked again (lib/noAnswer.js).
  const [retrying, setRetrying] = useState(false);
  // Back to the whole address the person was sent here from, tab and filters included (navigation-8).
  const back = location.state?.from;
  const from = back?.pathname ? `${back.pathname}${back.search || ''}${back.hash || ''}` : '/';
  // A sales-rep account used on a computer or tablet (server rule): the reason stays on the page, not in a
  // toast that disappears — whether it came from this sign-in or from a session that was stopped.
  // Read, not consumed: the stopped-session path reloads the page, so a reader that removed the key lost
  // the message on the second mount (audit 11 Nov 2026). It is cleared on a successful sign-in.
  const [restricted, setRestricted] = useState(() => {
    try { const s = sessionStorage.getItem(RESTRICTED_KEY); return s ? JSON.parse(s) : null; } catch { return null; }
  });

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  // Opened at the sign-in page with a kept session that the server then refused (a rep suspended, an account
  // switched off): the reason is written while this page is already on screen, so read it again once the
  // check is over (audit 11 Nov 2026, auth-device-4).
  useEffect(() => {
    if (loading) return;
    try { const s = sessionStorage.getItem(RESTRICTED_KEY); if (s) setRestricted(JSON.parse(s)); } catch { /* private window */ }
  }, [loading]);

  // This page is drawn under the first screen (index.html, #boot), in the same places. Once its logo is ready to
  // paint, that one is lifted off: one step, nothing moves (lib/boot.js).
  useEffect(() => {
    if (!document.getElementById('boot')) { endBoot(); return undefined; }
    let gone = false;
    const lift = () => { if (!gone) { gone = true; if (endBoot()) setPressed(true); } };
    const soon = () => requestAnimationFrame(() => requestAnimationFrame(lift));
    const ready = logo.current?.decode?.();
    if (ready) ready.then(soon, soon); else soon();
    const timer = setTimeout(lift, 2500); // a logo that will not come must not hold the page
    return () => { gone = true; clearTimeout(timer); };
  }, []);

  if (!loading && isAuthenticated) return <Navigate to={from} replace />;

  const onSubmit = async (values) => {
    const res = await login(values.email, values.password, { to: from, onRetry: () => setRetrying(true) });
    setRetrying(false);
    if (res.ok) {
      setRestricted(null);
      try { sessionStorage.removeItem(RESTRICTED_KEY); } catch { /* private window */ }
      offerToSave(values.email, values.password, res.user.name);
      navigate(from, { replace: true });
    } else if (res.reason === 'DEVICE_RESTRICTED') {
      setRestricted({ message: res.message, hint: res.hint });
    } else if (res.refusal) {
      // The right password, but the account is suspended or switched off: said in the card and kept there,
      // not in a toast that is gone in a few seconds. A wrong password stays a toast.
      setRestricted({ message: res.refusal });
    } else {
      toast.error(res.message);
    }
  };

  /* overflow-x only. A phone held sideways has 390 pixels of height and the
     card alone is taller than that, so the page has to be allowed to scroll —
     clipping it put the Log in button out of reach. The scene is fixed, so it
     stays where it is while the words move over it.

     data-login-scene: the stylesheet switches the status strip off here and
     paints the body the scene's own colour — this one screen runs under the
     phone's clock on purpose. */
  return (
    <div data-login-scene className="relative isolate min-h-dvh overflow-x-hidden text-white">
      <Scene />

      {/* One centred column at every size: the brand, one line, one button.
          ZELab, the port and the sea fill the rest of the glass, so the
          sections are as short as the words need and the room under them is
          the picture's. */}
      <div className="relative z-10 flex min-h-dvh flex-col">
        <section className="si-col flex-1">
          <Mark logoRef={logo} />
          <p className="si-bar" />
          <h2 className="si-line">We keep Tanzania <span>stocked.</span></h2>

          {/* The reason is shown once, inside the card, and the card opens by itself when there is one (it
              used to appear twice, the top copy half behind the card). */}
          <Gate defaultOpen={!!restricted || pressed}>
            {/* The same frosted glass as the install card (Nino, 10 Nov 2026, on
                the installed app: the form "looks big and bad, it should match
                the clean design"): see-through, warm, a title and two fields and
                one button. No subtitle, no red asterisks, labels you can tap. */}
            <div className="ls-card w-full rounded-2xl border border-white/[0.09] bg-[#140b0b]/72 px-4 pb-4 pt-3.5 shadow-[0_18px_44px_-22px_rgba(0,0,0,0.75)] backdrop-blur-2xl backdrop-saturate-150">
              <h1 className="ls-field text-[15px] font-medium tracking-tight text-white" style={stagger(0)}>Log in</h1>
              {restricted && (
                <div role="alert" className="mt-2.5 text-[12.5px] leading-snug">
                  <p className="font-medium text-rose-300">{restricted.message}</p>
                  {restricted.hint && <p className="mt-1 text-white/55">{restricted.hint}</p>}
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmit)} className="mt-3.5 space-y-3">
                <div className="ls-field" style={stagger(1)}>
                  <label htmlFor="login-email" className="mb-1 block text-[12px] text-white/50">Email</label>
                  <Input id="login-email" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="you@zelab.site"
                    className={FIELD} {...register('email')} />
                  {errors.email && <p className="mt-1 text-[11.5px] text-rose-400">{errors.email.message}</p>}
                </div>
                <div className="ls-field" style={stagger(2)}>
                  <label htmlFor="login-password" className="mb-1 block text-[12px] text-white/50">Password</label>
                  <div className="relative">
                    <Input id="login-password" type={showPwd ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="••••••••"
                      className={`${FIELD} !pr-10`} {...register('password')} />
                    <button type="button" onClick={() => setShowPwd((v) => !v)} aria-label={showPwd ? 'Hide password' : 'Show password'}
                      className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center cursor-pointer text-white/35 transition hover:text-white/70">
                      {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {errors.password && <p className="mt-1 text-[11.5px] text-rose-400">{errors.password.message}</p>}
                </div>
                <button type="submit" disabled={isSubmitting} style={stagger(3)} className="ls-field btn-primary !mt-4 w-full !rounded-xl !py-0 h-10 text-[14px] transition-transform active:scale-[0.985]">
                  {isSubmitting ? <><Loader2 className="h-4 w-4 animate-spin" />{retrying && 'Slow line, trying again'}</> : <>Log in <ArrowRight className="h-4 w-4" /></>}
                </button>
              </form>
              {/* There is no "forgot password" page: the administrator sets a new
                  one on the Users screen. So say that, and say it once, small. */}
              <p className="ls-field mt-3 text-center text-[11.5px] leading-snug text-white/40" style={stagger(4)}>
                Forgot your password? Ask your admin.
              </p>
            </div>
          </Gate>

          {/* Pinned to the foot of the screen — "The Distribution Chain by
              Nino", not the company's name again and not "Developed by"
              (Nino, 10 Nov 2026) — so it never prints itself across a carton. */}
          <p className="si-foot">
            <span>The Distribution Chain</span>
            <Credit />
          </p>
        </section>
      </div>
    </div>
  );
}
