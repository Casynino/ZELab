// WHEN THE APP ASKS AND NO ANSWER COMES BACK.
//
// 14 Dec 2026, Nino's iPhone: the server accepted one sign-in after another (200 in its log), but the answer
// was lost on its way back, and the page said "No connection" to a phone that was connected. The sign-in now asks again by itself:
// asking twice is harmless (it only hands out a fresh session), unlike a sale or a payment, which are never
// repeated. Pure, so it is tested on its own.

/** True when nothing came back at all: not a wrong password or any other refusal, which is an answer. */
export function isNoAnswer(err) {
  if (!err || err.response) return false;
  return ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(err.code) || err.message === 'Network Error';
}

/**
 * Ask, and ask again when no answer came. `send(timeoutMs)` makes one try. Stops at the first answer of any
 * kind, when the tries are used up, or when the device itself says it has no connection.
 */
export async function askAgain(send, {
  timeouts = [12_000, 15_000, 20_000],
  pause = (ms) => new Promise((r) => setTimeout(r, ms)),
  online = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
  onRetry = () => {},
} = {}) {
  for (let i = 0; ; i += 1) {
    try {
      return await send(timeouts[i]);
    } catch (err) {
      if (!isNoAnswer(err) || i === timeouts.length - 1 || !online()) throw err;
      onRetry(i + 1);
      await pause(400 * (i + 1));
    }
  }
}

/** How long a read may wait before it is given up (and asked again by the page): without a limit, a request
 *  lost when a phone moves between Wi-Fi and mobile data left its page loading for ever. Only reads: a save
 *  given up half way could be pressed twice. Files (PDF, Excel) take as long as they take. */
export const READ_TIMEOUT = 30_000;
export function readTimeout({ method, timeout, responseType } = {}) {
  if (timeout) return timeout;
  const read = (method || 'get').toLowerCase() === 'get';
  return read && responseType !== 'blob' ? READ_TIMEOUT : 0;
}
