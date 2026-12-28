// js/ui/nodes/memory/memory_place.js
// The line above the cells of a memory: what a cell is for and a list to go to a part of it.

/** For the option `place` of createMemoryFrame(). */
export const PLACE = `
  <div class="memory-place" hidden>
    <output></output>
    <select name="part" aria-label="Go to a part of the memory"></select>
  </div>
`;

/** Options of the list with the parts: a title that is always shown and the groups of parts. */
function createPartOptions(parts) {
  const title = new Option("Go to...", "", true, true);
  title.disabled = true;
  title.hidden = true;
  const groups = new Map();
  for (const { group, name, cell } of parts) {
    if (!groups.has(group)) {
      groups.set(group, document.createElement("optgroup"));
      groups.get(group).label = group;
    }
    groups.get(group).append(new Option(name, cell));
  }
  return [title, ...groups.values()];
}

/**
 * @param {object} frame see createMemoryFrame(), with PLACE in it
 * @param {(cell: number) => void} onPick a part was picked, gets its first cell
 */
export function createMemoryPlace(frame, onPick) {
  const line = frame.find(".memory-place");
  const output = line.querySelector("output");
  const list = line.querySelector("select");
  let shown = null; // the parts in the list as text
  list.addEventListener("change", () => {
    onPick(Number(list.value));
    list.value = "";
    frame.dump.el.focus();
  });
  return {
    /** @param {string} text what the cell is for */
    setText(text) {
      output.value = text;
    },

    /** @param {{ group: string, name: string, cell: number }[]|null} parts null: hides the line */
    setParts(parts) {
      line.hidden = !parts;
      const key = JSON.stringify(parts ?? []);
      if (shown === key) return; // an open list stays open
      shown = key;
      list.hidden = !parts?.length;
      list.replaceChildren(...createPartOptions(parts ?? []));
    }
  };
}
