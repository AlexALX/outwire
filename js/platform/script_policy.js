// js/platform/script_policy.js
// Which scripts a page may run: the part "script-src" of its Content-Security-Policy. It is the first script of the pages that run Lua, before anything
// else of them, and a usual one as old_browsers.js. What is the same for all browsers is in their HTML.
// Safari before 16 does not know the word that allows WebAssembly alone, so only there eval() has to be allowed too. Scripts inside of the page and
// those of other sites are never allowed.

(function () {
  "use strict";

  // Safari 16 has got both. Without exceptions of WebAssembly (before 15.2) Lua cannot run in any case, so nothing has to be allowed
  const isOldSafari = /^Apple/.test(navigator.vendor) && !Array.prototype.toSorted
    && typeof WebAssembly === "object" && typeof WebAssembly.Exception === "function";
  const meta = document.createElement("meta");
  meta.httpEquiv = "Content-Security-Policy";
  meta.content = "script-src 'self' " + (isOldSafari ? "'unsafe-eval'" : "'wasm-unsafe-eval'");
  document.head.appendChild(meta);
}());
