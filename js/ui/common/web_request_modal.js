// js/ui/common/web_request_modal.js
// Window "Web Request": asks before a chip sends a request with httpRequest(), see
// confirmHttpRequest in js/expression2/core/http.js.

import { createDialog, drawHeader, openDialog } from "./dialog.js";

// An Internet Connector of ALX PC waits 9 s for an answer, the last second is for the request
const ANSWER_SECONDS = 8;

const TEMPLATE = `
  ${drawHeader({ icon: "globe", title: "Web Request", tone: "warn" })}
  <div class="window-form">
    <p class="window-text"></p>
    <p class="web-request-address" tabindex="0"></p>
    <p class="window-note">The site sees your IP address and gets everything that is in this address.</p>
    <label class="window-switch">
      <span>Do the same for all requests of this chip <small>Until it gets another code or the page is reloaded</small></span>
      <input name="mute" type="checkbox" />
    </label>
  </div>
  <footer class="window-footer">
    <span class="window-message"></span>
    <button type="button" data-close="block"></button>
    <button type="button" class="primary" data-close="allow">Allow</button>
  </footer>
`;

/**
 * Where a request really goes: "http://good.com@bad.com" is sent to bad.com, and an address
 * without a site to the site of the page.
 * @returns {{ site: string, address: string }} site: "" if there is none
 */
export function describeAddress(url, pageUrl) {
  try {
    const { host, href } = new URL(url, pageUrl);
    return { site: host, address: href };
  } catch {
    return { site: "", address: url };
  }
}

/** Answers for all requests of a chip. They are only for the code that has asked: a chip can get another one, also from other chips. */
export function createRequestAnswers() {
  const answers = new Map(); // chipId -> { code, isAllowed }
  const getCode = (source) => (source ? JSON.stringify([source.code, source.includeFiles]) : "");
  return {
    /** @returns {boolean|undefined} undefined: the user has to be asked */
    get({ chipId, source }) {
      const answer = answers.get(chipId);
      return answer && answer.code === getCode(source) ? answer.isAllowed : undefined;
    },
    set: ({ chipId, source }, isAllowed) => answers.set(chipId, { code: getCode(source), isAllowed }),
    forget: (chipId) => answers.delete(chipId),
    forgetAll: () => answers.clear()
  };
}

/**
 * @param {object} page
 * @param {(chipId: string) => string} page.getChipName
 */
export function createWebRequestModal({ getChipName }) {
  let ui = null;
  let last = Promise.resolve(); // the windows are shown one after another
  const answers = createRequestAnswers();

  const build = () => {
    const dialog = createDialog("window window--narrow web-request-modal", "Web Request", TEMPLATE);
    dialog.tabIndex = -1;
    ui = {
      dialog,
      text: dialog.querySelector(".window-text"),
      address: dialog.querySelector(".web-request-address"),
      mute: dialog.querySelector("[name=mute]"),
      block: dialog.querySelector("[data-close=block]")
    };
  };

  /** Counts down on the button "Block" and closes the window at the end. */
  const startCountdown = () => {
    const end = performance.now() + ANSWER_SECONDS * 1000;
    const update = () => {
      const seconds = Math.ceil((end - performance.now()) / 1000);
      if (seconds > 0) ui.block.textContent = `Block (${seconds})`;
      else ui.dialog.close("timeout");
    };
    update();
    return setInterval(update, 100);
  };

  const ask = async (request) => {
    const known = answers.get(request);
    if (known !== undefined) return known;
    const { url, chipId } = request;
    if (!ui) build();
    const { site, address } = describeAddress(url, document.baseURI);
    ui.text.textContent = `${getChipName(chipId)} wants to send a request to ${site || "this address"}:`;
    ui.address.textContent = address;
    ui.mute.checked = false;

    const closed = openDialog(ui.dialog);
    // No button has the focus: the player may still hold Enter, which has made the chip ask
    ui.dialog.focus();
    const countdown = startCountdown();
    const answer = await closed;
    clearInterval(countdown);
    if (ui.mute.checked && answer !== "timeout") answers.set(request, answer === "allow");
    return answer === "allow";
  };

  return {
    /**
     * Resolves with whether the request may be sent. Without an answer in time it may not.
     * @param {{ url: string, chipId: string, source?: object }} request without source an answer stays when the code changes
     */
    confirm(request) {
      const answer = last.then(() => ask(request));
      last = answer.catch(() => {});
      return answer;
    },
    /** The chip is another one now: its requests are asked about again. */
    forget: answers.forget,
    /** All chips are other ones now. */
    forgetAll: answers.forgetAll
  };
}
