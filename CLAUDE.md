# ZELab (was Hao Stock) — project notes

## Credit
- The sign-in page's "The Distribution Chain by Nino ↗" credit links to Nino's portfolio, **https://www.casynino.com**, opening in a new tab (`rel="noopener noreferrer"`). The address lives in one place: `CREATOR_URL` in `client/src/lib/brand.js` (vercel.json's redirect repeats it, as config).
- The old in-app portfolio page (`/nino`) is gone. `/nino` and `/nino/*` redirect permanently to https://www.casynino.com (`vercel.json` redirects, plus a client route for the dev server and in-app links).
