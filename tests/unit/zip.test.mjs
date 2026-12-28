// Zip files: what comes out is what went in, and what is damaged is not taken for good.
import test from "node:test";
import assert from "node:assert/strict";
import { createZip, isZip, readZip } from "../../js/libs/zip.js";

const decode = (bytes) => new TextDecoder().decode(bytes);
const unpack = async (bytes) => Promise.all(readZip(bytes).map(async ({ path, read }) => [path, decode(await read())]));

test("files come back with their folders, also empty ones and names that are not Latin", async () => {
  const files = [["a/b/long.txt", "print(1)\n".repeat(500)], ["empty.txt", ""], ["a/\u0447\u0438\u043f.txt", "\u0442\u0435\u043a\u0441\u0442 \u{1F600}"]];
  const zip = await createZip(files.map(([path, content]) => ({ path, content })));
  assert.ok(isZip(zip));
  assert.ok(zip.length < 1000, "it is packed");
  assert.deepEqual(await unpack(zip), files);
  assert.deepEqual(await unpack(await createZip([])), []);
});

test("bytes that do not get smaller are stored, and the date is that of the file", async () => {
  const content = Uint8Array.from({ length: 300 }, (_, i) => (i * 7919 + (i * i) % 251) & 255);
  const zip = await createZip([{ path: "x", content, date: new Date(2026, 11, 27, 13, 45, 30) }]);
  const view = new DataView(zip.buffer);
  assert.equal(view.getUint16(8, true), 0);
  assert.equal(view.getUint16(12, true), (46 << 9) | (12 << 5) | 27);
  assert.equal(view.getUint16(10, true), (13 << 11) | (45 << 5) | 15);
  assert.deepEqual(await readZip(zip)[0].read(), content);
});

test("the crc is the one of other programs", async () => {
  const view = new DataView((await createZip([{ path: "x", content: "123456789" }])).buffer);
  assert.equal(view.getUint32(14, true), 0xcbf43926);
});

test("a part of a bigger buffer, folders and a comment at the end do not matter", async () => {
  const zip = await createZip([{ path: "a/", content: "" }, { path: "a/x.txt", content: "X" }]);
  const comment = new TextEncoder().encode("made by hand"), whole = new Uint8Array(5 + zip.length + comment.length);
  whole.set(zip, 5);
  whole.set(comment, 5 + zip.length);
  assert.deepEqual(await unpack(whole.subarray(5)), [["a/x.txt", "X"]]);
});

test("a zip file is known by its start", async () => {
  assert.ok(!isZip(new TextEncoder().encode("PRINT(1) # a code that is longer than nothing")));
  assert.ok(!isZip(new Uint8Array(3)));
});

test("a small file with too much in it is not unpacked", async () => {
  const content = new Uint8Array(3 * 1024 * 1024), zip = await createZip(["a", "b"].map((path) => ({ path, content })));
  assert.ok(zip.length < 10000);
  const [a, b] = readZip(zip, { maxSize: 5 * 1024 * 1024 });
  assert.equal((await a.read()).length, content.length);
  await assert.rejects(b.read(), /only 5 MB can be unpacked/); // the limit is for all files together

  const view = new DataView(zip.buffer);
  view.setUint32(view.getUint32(zip.length - 6, true) + 24, 100, true); // the list says that the first one is small
  await assert.rejects(readZip(zip, { maxSize: 1000 })[0].read(), (err) => /"a" is damaged/.test(err.message) && /more data/.test(err.cause.message));
});

test("a damaged file fails", async () => {
  const zip = await createZip([{ path: "x.txt", content: "abc ".repeat(100) }]);
  assert.throws(() => readZip(zip.subarray(0, zip.length - 30)), /damaged/);
  assert.throws(() => readZip(new Uint8Array(10)), /damaged/);
  const broken = zip.slice();
  broken[40] ^= 0xff; // in the data
  await assert.rejects(readZip(broken)[0].read(), /"x\.txt" is damaged/);
});
