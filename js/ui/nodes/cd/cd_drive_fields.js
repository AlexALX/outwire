// js/ui/nodes/cd/cd_drive_fields.js
// Settings of the parts of a CD drive as form fields, for the window of the drive.

import { escapeHtml } from "../../common/escape_html.js";
import { getBox, getNearest, getPartKind, toDrive, toPart } from "../../../libs/cd/layout.js";
import { PROP_MODELS, getPartModel } from "../../../libs/cd/models.js";
import { normalizeAngle } from "../../../libs/transform.js";
import { capturePair, getBeamAngle, setBeamAngle } from "./cd_drive_editor.js";
import { parseNumber } from "../../common/dialog.js";

const CUSTOM_SIZE = "custom";
const MIN_SIZE = 2;

const round = (value) => Math.round(value * 100) / 100 || 0;
const format = (value) => String(round(value));

/** Short name of what a part is, shown next to its label. */
export function getPartType(part) {
  const kind = getPartKind(part);
  if (kind === "prop" && part.config.collider) return "custom size";
  return kind === "prop" || kind === "gear" ? getPartModel(part.config.model).label : part.className;
}

// Numbers of a part by field name; a name with a dot is one number of a vector
const VECTORS = {
  pos: (_layout, part) => part.config.pos,
  angles: (_layout, part) => part.config.angles,
  size: (_layout, part) => getBox(part).size,
  end: (layout, part) => {
    const prop = layout.getById(part.config.ent2);
    return prop ? toDrive(prop, part.config.lpos2) : [0, 0, 0];
  }
};

/** Text for a number field. */
export function getFieldText(layout, part, name) {
  const [vector, index] = name.split(".");
  if (index !== undefined) return format(VECTORS[vector](layout, part)[index]);
  if (name === "beam") return format(getBeamAngle(part));
  const value = part.config[name];
  return value === null || value === undefined ? "" : format(value);
}

function writeVector(layout, part, vector, index, value) {
  const { config } = part;
  const next = [...VECTORS[vector](layout, part)];
  if (vector === "pos") {
    next[index] = value;
    config.pos = next;
  } else if (vector === "angles") {
    // As in the game, typed angles turn a prop around entity:pos()
    const pair = capturePair(layout, part);
    next[index] = round(normalizeAngle(value));
    config.angles = next;
    pair?.follow();
  } else if (vector === "size") {
    const { centre, size } = getBox(part);
    size[index] = Math.max(MIN_SIZE, value);
    config.collider = {
      type: "box",
      min: centre.map((c, i) => round(c - size[i] / 2)),
      max: centre.map((c, i) => round(c + size[i] / 2))
    };
  } else {
    next[index] = value;
    const prop = layout.getById(config.ent2);
    if (prop) config.lpos2 = getNearest(prop, toPart(prop, next)).map(round);
  }
}

/**
 * Writes a field into a part.
 * @returns {"ok"|"relist"|null} relist: the part needs other fields now, null: no change
 */
export function writeField(layout, part, input) {
  const { name, type, value } = input;
  const { config } = part;
  if (name === "label") {
    part.label = value;
    return "ok";
  }
  if (type === "checkbox") {
    config[name] = input.checked;
    return "ok";
  }
  if (name === "model") {
    if (value === CUSTOM_SIZE) {
      const { centre, size } = getBox(part);
      const at = (sign) => centre.map((c, i) => c + (sign * size[i]) / 2);
      config.collider = { type: "box", min: at(-1), max: at(1) };
    } else {
      config.model = value;
      delete config.collider;
    }
    return "relist";
  }
  if (name === "ent1" || name === "ent2") {
    config[name] = value;
    layout.attachHydraulic(part);
    return "ok";
  }
  const number = parseNumber(value);
  if (name === "track" && value.trim() === "") {
    config.track = null;
    return "ok";
  }
  if (number === null) return null;
  const [vector, index] = name.split(".");
  if (index !== undefined) writeVector(layout, part, vector, Number(index), number);
  else if (name === "beam") setBeamAngle(part, number);
  else config[name] = Math.max(0, number);
  return "ok";
}

const numberInput = (layout, part, name, attributes) =>
  `<input name="${name}" inputmode="decimal" autocomplete="off" value="${getFieldText(layout, part, name)}" ${attributes} />`;

function getInfo(layout, part) {
  const kind = getPartKind(part);
  if (kind === "prop") {
    return "The round handle turns the prop, the square ones change its size, in both views.";
  }
  if (kind === "gear") return "Turns the holder when it touches it from below. They tilt together.";
  if (kind === "lock") return "Holds the disc. The disc and the gear under it tilt with the holder.";
  if (kind === "ray") {
    const base = layout.getBase(part);
    return `LocalPos on ${escapeHtml(base?.label ?? "the drive")}: <code>${layout.getLocalPos(part).join(", ")}</code>`;
  }
  return `HomeLength: <code>${layout.getHomeLength(part)}</code>, the length that keeps the ray at its place.`;
}

/** HTML with the fields of one part. */
export function renderPartFields(layout, part) {
  const kind = getPartKind(part);
  const { config } = part;
  const number = (label, name, placeholder = "") =>
    `<label>${label}${numberInput(layout, part, name, `placeholder="${placeholder}"`)}</label>`;
  const vector = (label, name, axes) => `
    <div class="cd-vector"><span>${label}</span>${axes
      .map((axis, i) => numberInput(layout, part, `${name}.${i}`, `aria-label="${label} ${axis}" data-hint="${axis}"`))
      .join("")}</div>`;
  const check = (label, name) =>
    `<label>${label}<input name="${name}" type="checkbox"${config[name] ? " checked" : ""} /></label>`;
  const select = (label, name, options, current) => `
    <label>${label}<select name="${name}">${options
      .map(([value, text]) => `<option value="${escapeHtml(value)}"${value === current ? " selected" : ""}>${escapeHtml(text)}</option>`)
      .join("")}</select></label>`;
  const names = (parts) => parts.map((p) => [p.id, p.label]);
  const turn = `
    <div class="cd-vector cd-vector--two"><span>Turn by 90°</span>
      <button type="button" data-turn="0">Side view</button>
      <button type="button" data-turn="2">Top view</button>
    </div>`;
  const xyz = ["X", "Y", "Z"];
  // Not for a hydraulic, which has no place of its own
  const drawPlacement = () => vector("Position", "pos", xyz) + vector("Angle", "angles", ["pitch", "yaw", "roll"]) + turn;

  const fields = {
    prop: () =>
      select(
        "Model",
        "model",
        [...PROP_MODELS.map(({ model, label }) => [model, label]), [CUSTOM_SIZE, "Custom size"]],
        config.collider ? CUSTOM_SIZE : config.model
      ) +
      drawPlacement() +
      (config.collider ? vector("Size", "size", xyz) : "") +
      check("Entity output", "entityOutput"),
    gear: () => drawPlacement() + check("Entity output", "entityOutput"),
    lock: () => drawPlacement(),
    ray: () =>
      vector("Position", "pos", xyz) +
      number("Beam angle, 0 is up", "beam") +
      number("Range", "range") +
      number("Track length", "track", `free way, ${format(layout.getFreeWay(part))}`),
    hydraulic: () =>
      select("CD Ray", "ent1", names(layout.rays), config.ent1) +
      select("Attached to", "ent2", names(layout.props), config.ent2) +
      vector("Attachment", "end", xyz) +
      number("In/Out speed", "speed") +
      check("Fixed", "fixed") +
      check("Negate, added by e2_js", "negate")
  };
  return `
    <div class="cd-part-fields">
      <label>Name<input name="label" type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(part.label)}" /></label>
      ${fields[kind]()}
      <p class="cd-part-info">${getInfo(layout, part)}</p>
    </div>`;
}

/** Brings the numbers of an open form up to date, except the field being typed in. */
export function refreshPartFields(form, layout, part) {
  for (const input of form.querySelectorAll('input[inputmode="decimal"]')) {
    if (input === document.activeElement) continue;
    const text = getFieldText(layout, part, input.name);
    if (input.value !== text) input.value = text;
  }
  const info = form.querySelector(".cd-part-info");
  if (info) info.innerHTML = getInfo(layout, part);
}
