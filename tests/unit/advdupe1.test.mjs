// Files of the old Advanced Duplicator, and those of an old revision of AdvDupe2.
import test from "node:test";
import assert from "node:assert/strict";

import { decodeDupe, encodeDupe, isDupeFile } from "../../js/libs/advdupe2.js";
import { listChips, readChip } from "../../js/libs/e2_dupe.js";
import { compressLzma } from "../../js/libs/lzma.js";
import { decodeByteText, encodeByteText } from "../../js/libs/lua/byte_text.js";

/** @param {string} entities @param {string[]} strings of the dictionary, one letter is one byte */
const createOldFile = (entities, strings, { constraints = "H2{T:3;}3{S:\"Type\"=S:\"Weld\";}", end = "\r\n" } = {}) => Buffer.from([
  "[Info]", "Type:AdvDupe File", 'Description:"a base"', "Entities:2", "Constraints:1",
  "[More Information]", "FileVersion:0.84", "Head:7", "HoldPos:1,2,-10", "StartPos:100,200,300",
  "[Save]", `Entities:${entities}`, `Constraints:${constraints}`,
  "[Dict]", ...strings.map((text, i) => `${i + 1}:"${text}"`), `Saved:${strings.length}`
].join(end), "latin1");

const CHIP = "@name Old\x80@outputs A:string\x80A = \xa3;\n:\xa3";
const ENTITIES = 'HA1{N:7=T:B1;N:9=T:B2;}' +
  'B1{Y:1=Y:2;Y:3=Y:4;Y:5=T:C1;Y:6=V:1,2,30;Y:7=A:0,90,0;S:"loop"=T:C2;S:"sign"=S:"=";}' +
  'B2{Y:1=S:"prop_physics";S:"SavedParentIdx"=N:7;Y:6=V:5,-6,1e-005;Y:7=A:0,45,-1.#IND;Y:5=T:C3;}' +
  'C1{N:0=T:D1;}D1{Y:6=V:1,2,30;Y:7=A:0,90,0;S:"Frozen"=B:t;}C2{V:1,2,3;T:B1;B:f;}C3{N:0=T:D2;}D2{Y:6=V:50,60,70;}';
const STRINGS = ["Class", "gmod_wire_expression2", "_original", CHIP, "PhysicsObjects", "LocalPos", "LocalAngle"];

test("a file of the old Advanced Duplicator gives the same tables as one of AdvDupe2", () => {
  for (const end of ["\r\n", "\n"]) {
    const file = createOldFile(ENTITIES, STRINGS, { end });
    assert.ok(isDupeFile(file));
    const dupe = decodeDupe(file), { 7: chip, 9: prop } = dupe.Entities;
    assert.equal(dupe.Description, "a base");
    assert.deepEqual(dupe.HeadEnt, { Index: 7, Pos: "[100 200 310]", Z: 10 });
    assert.deepEqual(dupe.Constraints, [{ Type: "Weld" }]);
    // The height of the first entity is not in the places of AdvDupe2, and "Frozen" means the opposite there
    assert.deepEqual(chip.PhysicsObjects, { 0: { Frozen: false, Pos: "[1 2 20]", Angle: "{0 90 0}" } });
    assert.deepEqual([chip.sign, "LocalPos" in chip, chip.loop], ["=", false, { 1: "[1 2 3]", 3: false }]);
    assert.deepEqual(prop.PhysicsObjects[0].Pos, "[5 -6 -9.99999]", "what is parented has the place of the entity");
    assert.equal(prop.BuildDupeInfo.DupeParentID, 7);
    assert.equal(readChip(listChips(dupe)[0]).code, '@name Old\n@outputs A:string\nA = ";\n:"');
    assert.deepEqual(decodeDupe(encodeDupe(dupe)), dupe, "AdvDupe2 can have it too");
  }
});

test("damaged files of the old Advanced Duplicator are refused", () => {
  const file = createOldFile(ENTITIES, STRINGS).toString("latin1");
  const refuse = (text, message) => assert.throws(() => decodeDupe(Buffer.from(text, "latin1")), message);
  refuse(file.slice(0, 200), /damaged/);
  refuse(file.replace("C3{", "C4{"), /damaged/); // a table that is not there
  refuse(file.replace("B:t", "Q:t"), /unknown value "Q:t"/);
  const { Entities } = decodeDupe(createOldFile('H1{N:1=T:2;}2{S:"Class"=S:"a";S:"__proto__"=T:3;}3{S:"x"=N:1;}', []));
  assert.equal(Object.getPrototypeOf(Entities[0]), Object.prototype);
  assert.equal({}.x, undefined);
});

test("AdvDupe2 files of revision 3 have the line ends of Windows everywhere", () => {
  const word = (text) => [text.length, ...Buffer.from(text)];
  const tables = Uint8Array.from([255, ...word("Entities"), 254, 255, ...word("Class"), ...word("a\n\r\nb"), 0, 0, 0]);
  const header = "AD2F\x03\nname\x01me\x01check\x01\r\n\t\n\x01\x02\n";
  const file = `${header}${Buffer.from(compressLzma(tables)).toString("latin1")}`;
  const write = (text) => Buffer.from(text.replaceAll("\n", "\r\n"), "latin1"); // as a text file
  assert.deepEqual(decodeDupe(write(file)), { Entities: [{ Class: "a\n\r\nb" }] });
  assert.throws(() => decodeDupe(write(file.replace("\x03", "\x02"))), /revision 2 are not supported/);
});

test("bytes that are no text stay the same", () => {
  const bytes = Uint8Array.from({ length: 600 }, (_, i) => (i * 7) & 0xff);
  assert.deepEqual(encodeByteText(decodeByteText(bytes)), bytes);
  assert.equal(decodeByteText(new TextEncoder().encode("я 😀 \ufeff")), "я 😀 \ufeff");
});
