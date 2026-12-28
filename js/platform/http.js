// js/platform/http.js
// Requests of chips to other sites, sent by the browser.

/**
 * Resolves with the body of any answer, also of "404 Not Found": http.Fetch() of the game does so too.
 * @param {string} url
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function sendHttpRequest(url, { signal } = {}) {
  const response = await fetch(url, { signal });
  return new Uint8Array(await response.arrayBuffer());
}
