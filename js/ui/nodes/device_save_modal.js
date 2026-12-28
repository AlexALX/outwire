// js/ui/nodes/device_save_modal.js
// Window with the name and the format of a file for the data of a disc or a DHDD: a dupe of AdvDupe2, the same dupe as JSON or an image
// of the bytes. It asks the same for a .zip with several of them.

import { toFileNamePart } from "../../circuit/blueprint_file.js";
import { createDialog, drawHeader, formatSize, openDialog } from "../common/dialog.js";

/** @typedef {"txt"|"json"|"img"} DeviceFormat */

const FORMATS = {
  txt: ["AdvDupe2", ".txt, opens in the game from data/advdupe2. Do not edit it as text"],
  json: ["JSON", ".json, readable text, for the console command advdupe2_from_json"],
  img: ["Image", ".img"]
};

const getTemplate = ({ title, imageHint, hint }) => `
  ${drawHeader({ icon: "save", title, tone: "memory" })}
  <form class="window-form" novalidate>
    <label class="window-field">File name<input name="fileName" type="text" autocomplete="off" spellcheck="false" /></label>
    <fieldset data-parts hidden>
      <legend>What to save</legend>
      <div class="segments" role="group" aria-label="What to save"></div>
      <p class="window-note" data-tone="warn" role="status"></p>
    </fieldset>
    <fieldset data-variants hidden>
      <legend>Device in the game</legend>
      <div class="segments" role="group" aria-label="Device in the game"></div>
    </fieldset>
    <fieldset>
      <legend>Format</legend>
      ${Object.entries(FORMATS).map(([format, [name, note]]) => `
      <label class="window-choice">
        <input name="format" type="radio" value="${format}" />
        <span>${name} <small>${note}${format === "img" ? imageHint : ""}</small></span>
        <output name="${format}Size"></output>
      </label>`).join("")}
    </fieldset>
    ${hint ? `<p class="window-note">${hint}</p>` : ""}
  </form>
  <footer class="window-footer">
    <span class="window-message" role="status"></span>
    <button type="button" data-close="">Cancel</button>
    <button type="button" class="primary" data-close="apply">Save</button>
  </footer>
`;

/**
 * Buttons of which one is pressed.
 * @param {Element} fieldset it is hidden without them
 * @param {{ id: string, title: string }[]} items
 * @param {string} current id
 * @param {(id: string) => void} onPick
 */
function showSegments(fieldset, items, current, onPick) {
  fieldset.hidden = !items.length;
  const segments = fieldset.querySelector(".segments");
  segments.replaceChildren(...items.map(({ id, title }) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = title;
    btn.setAttribute("aria-pressed", String(id === current));
    btn.onclick = () => {
      for (const other of segments.children) other.setAttribute("aria-pressed", String(other === btn));
      onPick(id);
    };
    return btn;
  }));
}

/**
 * @typedef {object} DeviceFile
 * @property {string} name
 * @property {(format: DeviceFormat, variant?: string) => Promise<Uint8Array>} write
 * @property {string} [title] on the button that picks it, if there are several
 * @property {string} [note] what the user should know about an image
 * @property {string} [warning] what is wrong with it in any format
 * @property {{ id: string, title: string }[]} [variants] the user can pick one of them
 * @property {string} [variant] the id of the first one
 */

/**
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.optionsKey in localStorage: `format` of one file, `archiveFormat` of those in a .zip
 * @param {string} options.fallback name of a file without one
 * @param {string} options.imageHint what an image has, after ".img"
 * @param {string} [options.hint] below the formats
 */
export function createDeviceSaveModal({ title: usualTitle, optionsKey, fallback, imageHint, hint = "" }) {
  let ui = null;
  let opened = 0; // number of the current files: older ones must not write their sizes
  let isArchive = false; // it is about a .zip
  let errors = {}; // format -> why this cannot be saved like that
  let imageNote = ""; // what the user should know about an image

  const loadOptions = () => {
    try {
      return JSON.parse(localStorage.getItem(optionsKey)) ?? {};
    } catch {
      return {};
    }
  };
  /** @param {"format"|"archiveFormat"} key */
  const loadFormat = (key) => {
    const format = loadOptions()[key];
    return Object.hasOwn(FORMATS, format ?? "") ? format : "txt";
  };
  const saveFormat = (key, format) => {
    try {
      localStorage.setItem(optionsKey, JSON.stringify({ ...loadOptions(), [key]: format }));
    } catch {}
  };

  const updateMessage = () => {
    const error = errors[ui.fields.format.value];
    ui.save.disabled = Boolean(error);
    ui.message.textContent = error || (ui.fields.format.value === "img" ? imageNote : "");
    if (error) delete ui.message.dataset.tone;
    else ui.message.dataset.tone = "warn";
  };

  const updateFileName = () => {
    const { fileName, format } = ui.fields;
    const name = toFileNamePart(fileName.value.trim().replace(/\.(txt|json|img|zip)$/i, "")) || fallback;
    fileName.value = `${name}.${isArchive ? "zip" : format.value}`;
  };

  const build = () => {
    const dialog = createDialog("window window--narrow", usualTitle, getTemplate({ title: usualTitle, imageHint, hint }));
    const form = dialog.querySelector("form");
    ui = {
      dialog, title: dialog.querySelector(".window-title strong"), fields: form.elements, message: dialog.querySelector(".window-message"),
      save: dialog.querySelector(".primary"), parts: dialog.querySelector("[data-parts]"), variants: dialog.querySelector("[data-variants]")
    };
    form.addEventListener("change", () => {
      updateFileName();
      updateMessage();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (ui.save.disabled) return;
      dialog.close("apply");
    });
  };

  /** Writes into the window what it starts with. */
  const fill = ({ title, name, wanted }) => {
    const { fileName, format } = ui.fields;
    ui.title.textContent = title;
    ui.dialog.setAttribute("aria-label", title);
    format.value = wanted;
    fileName.value = name;
    updateFileName();
    updateMessage();
  };

  /** @returns {Promise<boolean>} false: cancelled */
  const ask = async () => {
    const { fileName } = ui.fields;
    const closed = openDialog(ui.dialog);
    // The name without the extension is ready to be replaced
    fileName.focus();
    fileName.setSelectionRange(0, fileName.value.lastIndexOf("."));
    if ((await closed) !== "apply") return false;
    updateFileName();
    return true;
  };

  /** All files are made at once to show their sizes. @returns {Record<DeviceFormat, Promise<Uint8Array>>} */
  const makeContents = (write) => {
    const contents = {};
    opened += 1;
    const id = opened;
    errors = {};
    for (const key of Object.keys(FORMATS)) {
      const size = ui.fields[`${key}Size`];
      size.value = "...";
      contents[key] = write(key);
      contents[key].then(
        (bytes) => {
          if (id === opened) size.value = formatSize(bytes.length);
        },
        (err) => {
          if (id !== opened) return;
          size.value = "Not possible";
          errors[key] = err.message;
          updateMessage();
        }
      );
    }
    return contents;
  };

  return {
    /**
     * @param {DeviceFile[]} files the user picks one of them
     * @param {number} [first] index of the one that is picked at first
     * @returns {Promise<{ fileName: string, format: DeviceFormat, content: Promise<Uint8Array> }|null>} null: cancelled
     */
    async open(files, first = 0) {
      if (!ui) build();
      isArchive = false;
      errors = {};
      let contents = {}, wantedVariant = null, givenName = "";
      const pickVariant = ({ write }, id) => {
        contents = makeContents((format) => write(format, id));
        updateMessage();
      };
      const pickFile = (file) => {
        const { note = "", warning = "", variants = [], variant = "" } = file;
        const { fileName } = ui.fields;
        imageNote = note;
        ui.parts.querySelector(".window-note").textContent = warning;
        // A name that the user has written stays
        if (fileName.value === givenName) {
          fileName.value = file.name;
          updateFileName();
          givenName = fileName.value;
        }
        const id = variants.some((item) => item.id === wantedVariant) ? wantedVariant : variant;
        showSegments(ui.variants, variants, id, (next) => {
          wantedVariant = next;
          pickVariant(file, next);
        });
        pickVariant(file, id);
      };
      fill({ title: usualTitle, name: files[first].name, wanted: loadFormat("format") });
      givenName = ui.fields.fileName.value;
      const parts = files.length > 1 ? files.map(({ title }, i) => ({ id: String(i), title })) : [];
      showSegments(ui.parts, parts, String(first), (id) => pickFile(files[id]));
      pickFile(files[first]);
      if (!(await ask())) return null;
      const { fileName, format } = ui.fields;
      saveFormat("format", format.value);
      return { fileName: fileName.value, format: format.value, content: contents[format.value] };
    },

    /**
     * Asks how several of them go into a .zip.
     * @param {{ title: string, fileName: string, imageNote: Promise<string> }} archive imageNote: what the user should know about images
     * @returns {Promise<{ fileName: string, format: DeviceFormat }|null>} null: cancelled
     */
    async openArchive({ title, fileName, imageNote: laterNote }) {
      if (!ui) build();
      opened += 1;
      const id = opened;
      isArchive = true;
      errors = {};
      imageNote = "";
      ui.parts.hidden = ui.variants.hidden = true;
      for (const key of Object.keys(FORMATS)) ui.fields[`${key}Size`].value = "";
      fill({ title, name: fileName, wanted: loadFormat("archiveFormat") });
      laterNote.then(
        (note) => {
          if (id !== opened) return;
          imageNote = note;
          updateMessage();
        },
        () => {} // packing them says it
      );
      if (!(await ask())) return null;
      const format = ui.fields.format.value;
      saveFormat("archiveFormat", format);
      return { fileName: ui.fields.fileName.value, format };
    }
  };
}
