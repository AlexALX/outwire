// js/circuit/dupe/dupe_motd.js
// The message of the day in the game, which has nothing like it: a Constant Value. Its first output is "Closed" and always 1, so whatever waits
// for it here starts at once there. The second one is the text, which the game shows to whoever looks at the entity. The message as it was
// written is in the notes, see dupe_notes.js.

import { MotdNode } from "../../contraptions/motd.js";
import { toPlainText } from "../../libs/text_markup.js";

const VALUE = "gmod_wire_value";
const LINE = 90; // letters, the game does not break the lines of what it shows

/** Names of the outputs here by their numbers in the game. */
export const MOTD_OUTPUTS = Object.freeze([["1", "Closed"]]);

/** Breaks long lines between words. */
const wrapLine = (line) => line.split(" ").reduce((lines, word) => {
  const last = lines.at(-1);
  if (last === undefined || last.length + word.length >= LINE) lines.push(word);
  else lines[lines.length - 1] = `${last} ${word}`;
  return lines;
}, []).join("\n");

/** The game reads "\n" and others in the texts of a Constant Value. */
const escapeText = (text) => text.replaceAll("\\", "\\\\");

/**
 * What stands in the game for an entity of the circuit.
 * @param {object} entity @param {Map<string, Function>} entityClasses
 * @returns {object} a Constant Value for the message of the day, every other entity is itself
 */
export function getGameEntity(entity, entityClasses) {
  if (!(entity instanceof MotdNode)) return entity;
  const { title, text } = entity.message, Value = entityClasses.get(VALUE);
  const value = new Value({ id: entity.id, wireName: title });
  // Not through its constructor, which cuts long texts
  value.config.values = [
    { name: "Closed", type: "n", value: "1" },
    { name: "Text", type: "s", value: escapeText(toPlainText(text).split("\n").map(wrapLine).join("\n")) }
  ];
  value.hasSpecialOutput = (name) => entity.hasSpecialOutput(name);
  return value;
}

/**
 * The message of the day from the note of its Constant Value.
 * @param {{ className: string }} record of the entity as the game has it @param {any} message what the note says, anybody can have written it
 * @returns {object|null} a record, null: it is none
 */
export const readMotd = ({ className }, message) =>
  (className === VALUE && message !== null && typeof message === "object" ? { className: MotdNode.className, config: { title: message.title, text: message.text } } : null);
