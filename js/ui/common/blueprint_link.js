// js/ui/common/blueprint_link.js
// An address of the nodes page that opens a circuit: "#blueprint=alx_pc/full_pc" is one of the site, by its path in samples/parts/ without
// ".json", "#saved=My Folder/My PC" one that the user has saved, which only the same browser has.
// It is after "#" and not after "?", so that another link does not load the page again: it can ask before the circuit gets lost.

/** @typedef {{ site: string }|{ saved: string }} BlueprintLink site: a file of the list of the site, saved: a name in "Circuits" */

/**
 * What an address asks for, null: nothing. It can be anything: only what is in the lists may be opened.
 * @param {string} hash of the address, with its "#"
 * @returns {BlueprintLink|null}
 */
export function readBlueprintLink(hash) {
  const params = new URLSearchParams(hash.slice(1));
  const site = params.get("blueprint"), saved = params.get("saved");
  if (site) return { site: `${site.replace(/\.json$/, "")}.json` };
  return saved ? { saved } : null;
}

/** The other way round, "" for null. @param {BlueprintLink|null} link */
export function makeBlueprintLink(link) {
  if (!link) return "";
  const path = encodeURIComponent(link.saved ?? link.site.replace(/\.json$/, "")).replaceAll("%2F", "/");
  return `#${link.saved ? "saved" : "blueprint"}=${path}`;
}
