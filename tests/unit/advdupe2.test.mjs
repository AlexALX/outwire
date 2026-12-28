import test from "node:test";
import assert from "node:assert/strict";
import { decodeDupe, encodeDupe, isDupeFile, readDupeCode } from "../../js/libs/advdupe2.js";
import { compressLzma, decompressLzma } from "../../js/libs/lzma.js";

/** File of the game with tables that are already encoded. */
function createFile(revision, tables, check = "\r\n\t\n") {
  return Buffer.concat([
    Buffer.from(`AD2F${String.fromCharCode(revision)}\nname\x01me\x01check\x01${check}\x01\x02\n`),
    compressLzma(Uint8Array.from(tables))
  ]);
}

test("LZMA gives back what was compressed", () => {
  let seed = 7;
  const random = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed / 2 ** 32;
  };
  const noise = Uint8Array.from({ length: 5000 }, () => random() * 256);
  // Copies at all distances and of all lengths, between random bytes
  const mixed = [];
  while (mixed.length < 200000) {
    const from = Math.floor(random() ** 3 * mixed.length);
    const length = Math.floor(random() ** 4 * 600);
    for (let i = 0; i < length; i += 1) mixed.push(mixed[mixed.length - from - 1] ?? 0);
    mixed.push(Math.floor(random() * 256));
  }
  const samples = [[], [0], [255, 255], new Array(3000).fill(0xff), new Array(70000).fill(0), noise, mixed];
  for (const sample of samples) {
    const source = Uint8Array.from(sample);
    const packed = compressLzma(source);
    assert.deepEqual(decompressLzma(packed, 1e6), source);
    assert.equal(packed[0], 0x5d); // the header of util.Compress
  }
  assert.ok(compressLzma(new Uint8Array(70000)).length < 100);
});

test("LZMA data that is damaged is refused", () => {
  const source = Uint8Array.from({ length: 4000 }, (_, i) => (i * i) >> 3);
  const packed = compressLzma(source);
  assert.throws(() => decompressLzma(packed, 3999), /too big/);
  assert.throws(() => decompressLzma(packed.subarray(0, 200), 1e6), /cut off|damaged/);
  assert.throws(() => decompressLzma(new Uint8Array(4), 1e6), /not LZMA/);
});

test("a dupe keeps its tables like the JSON of the game", () => {
  const dupe = {
    Entities: { 321: { Class: "prop", "4.1.0": 3, 0: -0.1, long: "я".repeat(300), Frozen: true } },
    Constraints: [],
    HeadEnt: { Index: 321, Pos: "[-332.5 0 1e-7]", Angle: "{0 -90 0}", Z: 14.25 },
    Description: "[not a vector]"
  };
  const file = encodeDupe(dupe, new Date(2026, 11, 3, 21, 5));
  assert.ok(isDupeFile(file));
  assert.match(Buffer.from(file).toString("latin1"), /^AD2F\x05\nname\x01e2_js\x01date\x0103 December 2026\x01time\x0109:05 PM\x01timezone\x01[+-]\d{4}\x01size\x01\d+\x01check\x01\r\n\t\n\x01\x02\n\x5d\0\0\x01\0/);
  assert.deepEqual(decodeDupe(file), dupe);

  // Numbers are the keys of the game, not text: 251 is a number, 246 the end of a table
  const tables = decompressLzma(file.subarray(file.indexOf(2, 6) + 2), 1e6);
  assert.deepEqual([...tables.subarray(0, 12)], [255, 8, ...Buffer.from("Entities"), 255, 251]);
});

test("the code of an E2 in a dupe comes back with its quotes and lines", () => {
  // "р" is D1 80 and "У" is D0 A3: the bytes that stand for a line and a quote
  const code = '@name "Урок"\n#p\u00a3 \ufeff😀\n\nprint("р")\n';
  const original = Buffer.concat([...code].map((char) => (char === '"' ? Buffer.of(163) : char === "\n" ? Buffer.of(128) : Buffer.from(char))));
  const other = [0xff, 0xd1, 0x20, 0xed, 0xa0, 0x80, 0xe2, 0x82]; // no UTF-8 at all
  const tables = [
    255, 9, ...Buffer.from("_original"), original.length, ...original,
    5, ...Buffer.from("other"), other.length, ...other, 246
  ];
  const dupe = decodeDupe(createFile(5, tables));
  assert.equal(readDupeCode(dupe._original), code);
  assert.ok(!dupe._original.includes("\ufffd"));

  // Also as JSON nothing is lost, and the game gets the same bytes
  const file = encodeDupe(JSON.parse(JSON.stringify(dupe)));
  assert.deepEqual([...decompressLzma(file.subarray(file.indexOf(2, 6) + 2), 1e6)], tables);
});

test("a dupe of revision 4 can be read", () => {
  const text = (value) => [value.length, ...Buffer.from(value)];
  // { a = { "x", "x" }, b = <the same table>, c = "long", d = { true } }
  const tables = [
    255, ...text("a"), 254, ...text("x"), ...text("x"), 0,
    ...text("b"), 247, 2, 0,
    ...text("c"), 248, ...Buffer.from("long"), 0,
    ...text("d"), 254, 253, 0, 0
  ];
  assert.deepEqual(decodeDupe(createFile(4, tables)), { a: ["x", "x"], b: ["x", "x"], c: "long", d: [true] });
});

test("files that cannot be read say why", () => {
  const good = Buffer.from(encodeDupe({ Entities: {} }));
  const notepad = Buffer.from(good.map((byte) => byte || 0x20));
  assert.throws(() => decodeDupe(notepad), /saved in a text editor/);
  assert.throws(() => decodeDupe(createFile(5, [246], "\n\t\n")), /saved in a text editor/);
  assert.throws(() => decodeDupe(createFile(2, [246])), /revision 2/);
  assert.throws(() => decodeDupe(good.subarray(0, good.length - 9)), /Cannot read the AdvDupe2 file/);
  assert.throws(() => decodeDupe(createFile(5, new Array(200).fill(254))), /nested too deeply/);
  assert.throws(() => decodeDupe(Buffer.from("{}")), /not an AdvDupe2 file/);
});
