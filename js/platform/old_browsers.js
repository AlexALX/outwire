// js/platform/old_browsers.js
// What the oldest supported browsers do not have, see "Browsers" in docs/build_and_tests.md. Each page loads it as a usual script before its modules:
// a browser that does not understand those can still run it and say so. So it is written for browsers that are much older, and imports nothing.
// editor.html?oldbrowser shows what somebody with such a browser sees.

(function () {
  "use strict";

  const note = document.getElementById("load-note");

  /** Whoever has all of it also understands the code of the modules. */
  function isTooOld() {
    return !(Object.hasOwn && Array.prototype.at && Array.prototype.findLast && window.structuredClone
      && window.HTMLDialogElement && window.CSS && CSS.supports && CSS.supports("height", "1dvh"));
  }

  function hide(selector) {
    note.querySelector(selector).style.display = "none";
  }

  if (isTooOld() || /[?&]oldbrowser\b/.test(location.search)) {
    document.documentElement.setAttribute("data-old-browser", ""); // the page does not start, see js/ui/common/load_note.js
    note.querySelector("strong").textContent = "This browser is too old for this page.";
    hide(".load-note-file");
    hide(".load-note-old span"); // "may be"
    note.className += " is-shown";
    return;
  }
  if (location.protocol === "file:") hide(".load-note-old");

  function add(owner, name, value) {
    if (!owner[name]) Object.defineProperty(owner, name, { value: value, writable: true, configurable: true });
  }

  // Safari 17.4, Chrome 117, Firefox 119
  add(Map, "groupBy", function (items, getKey) {
    const groups = new Map();
    let index = 0;
    for (const item of items) {
      const key = getKey(item, index), group = groups.get(key);
      index += 1;
      if (group) group.push(item);
      else groups.set(key, [item]);
    }
    return groups;
  });

  // Safari 16, Chrome 110
  add(Array.prototype, "toSorted", function (compare) { return Array.from(this).sort(compare); });
  add(Array.prototype, "toReversed", function () { return Array.from(this).reverse(); });

  // Safari 17, Chrome 120
  add(URL, "canParse", function (url, base) {
    try {
      return Boolean(new URL(url, base));
    } catch (err) {
      return false;
    }
  });

  // Safari 16
  add(AbortSignal, "timeout", function (time) {
    const controller = new AbortController();
    setTimeout(function () { controller.abort(new DOMException("The operation timed out.", "TimeoutError")); }, time);
    return controller.signal;
  });
  add(HTMLFormElement.prototype, "requestSubmit", function () {
    const button = document.createElement("button");
    button.hidden = true;
    this.append(button);
    button.click();
    button.remove();
  });
}());
