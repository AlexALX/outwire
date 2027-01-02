// js/platform/http.js
// Requests of chips to other sites, sent by the browser.

const PROBE_TIMEOUT = 5000; // ms
const LOCAL_HOST = /^(localhost|.+\.localhost|127(\.\d+){3}|\[::1\])$/; // a page with https may load these with http too

const getPage = () => globalThis.location ?? null;

/**
 * Is there a site at all? The browser does not tell scripts why a request has failed, but with "no-cors" it sends one without the permission of the
 * site and only hides the answer. HEAD, as nothing may happen there twice.
 */
async function isReachable(url, signal = AbortSignal.timeout(PROBE_TIMEOUT)) {
  try {
    await fetch(url, { method: "HEAD", mode: "no-cors", credentials: "omit", cache: "no-store", signal });
    return true;
  } catch {
    return false;
  }
}

/** @returns {Promise<string>} why fetch() has failed, "": nothing more is known than what its error says */
async function explainFailure(url, signal) {
  const page = getPage();
  let address;
  try {
    address = new URL(url, page?.href);
  } catch {
    return "";
  }
  const { protocol, origin, host, hostname } = address;
  if (!/^https?:$/.test(protocol)) return "";
  if (protocol === "http:" && page?.protocol === "https:" && !LOCAL_HOST.test(hostname)) {
    return `The browser does not allow requests to "http://" from this page, try "https://${host}"`;
  }
  if (origin !== page?.origin && await isReachable(url, signal)) {
    return `${host} does not allow requests from other sites (CORS), so this address is not supported in a browser`;
  }
  if (globalThis.navigator?.onLine === false) return "Connection error: there is no connection to the Internet";
  // Some sites forbid even hidden answers (Cross-Origin-Resource-Policy), nothing tells them from those that are not there
  return `Connection error: no answer from ${host}, it is not there or blocks other sites`;
}

/** Chips only reach sites: no "blob:", "data:" or files, which a browser would open too. An address without a site belongs to that of the page. */
function checkAddress(url) {
  const base = getPage()?.href;
  if (!URL.canParse(url, base)) return; // fetch() tells what is wrong with it
  const { protocol } = new URL(url, base);
  if (!/^https?:$/.test(protocol)) throw new Error(`Only "http://" and "https://" are supported, not "${protocol}"`);
}

/**
 * Resolves with the body of any answer, also of "404 Not Found": http.Fetch() of the game does so too. Its errors say whether there is no connection
 * or the site does not let other sites read its answers (CORS).
 * @param {string} url
 * @param {{ signal?: AbortSignal, method?: string, headers?: Record<string, string>, body?: string|Uint8Array }} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function sendHttpRequest(url, { signal, method, headers, body } = {}) {
  checkAddress(url);
  let response;
  try {
    response = await fetch(url, { signal, method, headers, body, credentials: "omit" }); // a chip does not act for the user
  } catch (err) {
    if (signal?.aborted) throw err;
    const reason = await explainFailure(url, signal);
    signal?.throwIfAborted();
    throw reason ? new Error(reason, { cause: err }) : err;
  }
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * The same function, but the user hears of failures too: a chip may say nothing of them.
 * @param {typeof sendHttpRequest} send
 * @param {(text: string) => void} report
 * @returns {typeof sendHttpRequest}
 */
export const withFailureReport = (send, report) => async (url, options) => {
  try {
    return await send(url, options);
  } catch (err) {
    report(`Web request failed: ${err?.message || err} (${url.length > 200 ? `${url.slice(0, 200)}...` : url})`);
    throw err;
  }
};
