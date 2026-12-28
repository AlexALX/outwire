// js/ui/editor/assist/auto_completion.js
// Everything that helps while the user types, as one option of CodeEditor: suggestions, the arguments of a function, and brackets that do
// not come twice. The editor does not import it, so whoever does not want it does not load it.

import { loadE2Reference } from "../expression2/e2_reference.js";
import { ArgumentHint } from "./argument_hint.js";
import { CompletionList } from "./completion_list.js";
import { InsertedEnds } from "./inserted_ends.js";

/**
 * @typedef {object} Completion what a CodeEditor calls
 * @property {(insertion: { start: number, end: number, text: string, cursor: number }) => void} insert see replaceText()
 * @property {() => void} update the code is drawn with what the user has typed
 * @property {() => void} close there is another code
 * @property {(event: KeyboardEvent) => boolean} handleKey true: this key was for the suggestions, the editor may not use it
 */

/**
 * @param {object} [options]
 * @param {boolean} [options.isForGame] also what this project does not have
 * @param {() => boolean} [options.isOn] false: only Ctrl+Space shows something
 * @param {() => object|null} [options.getFiles] for the path of an #include, see findSuggestions()
 * @param {() => Promise<import("../expression2/e2_reference.js").E2Reference>} [options.load] the functions, events and constants
 * @returns {(field: { parent: HTMLElement, textarea: HTMLTextAreaElement, highlightEl: HTMLElement, getIncludes: () => object|null, onMove: () => void }) => Completion}
 *   for the option "completion" of CodeEditor, onMove: the cursor went over a sign without writing it
 */
export function createCompletion({ load = loadE2Reference, ...options } = {}) {
  return ({ onMove, ...field }) => {
    const all = { ...options, load, ...field };
    const ends = new InsertedEnds(field.textarea, () => {
      list.close();
      hint.refresh();
      onMove();
    });
    const list = new CompletionList({ ...all, insert: (insertion) => ends.insert(insertion) });
    const hint = new ArgumentHint({ ...all, getListPlace: () => (list.isOpen ? list.el.getBoundingClientRect() : null) });
    return {
      insert: (insertion) => ends.insert(insertion),
      update() {
        list.update();
        hint.update(); // where the list leaves room
      },
      close() {
        list.close();
        hint.close();
        ends.clear();
      },
      handleKey(event) {
        const isForList = list.handleKey(event);
        if (hint.handleKey(event, isForList) || isForList) return true;
        ends.handleKey(event);
        return false;
      }
    };
  };
}
