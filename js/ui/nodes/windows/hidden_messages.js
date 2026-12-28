// js/ui/nodes/windows/hidden_messages.js
// Which messages of circuits the user does not want to see again. Only hashes are kept, so a message with another text is a new one,
// and the same one stays hidden in a copy of its circuit.

import { hashText } from "../../../libs/text_hash.js";

const STORAGE_KEY = "e2nodes.hiddenMessages";
const MAX_HIDDEN = 300; // the oldest ones are forgotten

/** @param {import("../../../contraptions/motd.js").Message} message */
const getHash = ({ title, text }) => hashText(`${title}\n${text}`);

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved.filter((hash) => typeof hash === "string") : [];
  } catch {
    return []; // damaged, or the browser does not allow to keep data
  }
}

/** @param {import("../../../contraptions/motd.js").Message} message */
export const isMessageHidden = (message) => load().includes(getHash(message));

/** @param {import("../../../contraptions/motd.js").Message} message @param {boolean} isHidden */
export function setMessageHidden(message, isHidden) {
  const hash = getHash(message), others = load().filter((other) => other !== hash);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...others, ...(isHidden ? [hash] : [])].slice(-MAX_HIDDEN)));
  } catch {
    // Then it is shown again
  }
}
