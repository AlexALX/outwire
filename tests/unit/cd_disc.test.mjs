import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getCellBytes } from "../../js/libs/alx_pc/cells.js";
import {
  getAlxDiscSummary,
  getAlxSectorNumber,
  getAlxSectorPlace,
  getAlxSectorPlaces,
  getImageLosses
} from "../../js/libs/alx_pc/disc.js";
import { readDiscLayout } from "../../js/libs/alx_pc/disc_layout.js";
import { ALX_DISC_TYPES, findAlxDiscType } from "../../js/libs/alx_pc/drives.js";
import { decodeDupe } from "../../js/libs/advdupe2.js";
import {
  DISC_SURFACE_Z,
  getDiscGeometry,
  getDiscSummary,
  getRawPosition,
  getReachableSectors,
  getSector,
  getTrackEdges,
  normalizeDiscSettings,
  packSectors,
  sectorsOnTrack,
  unpackSectors
} from "../../js/libs/cd/disc.js";
import { SectorArea } from "../../js/libs/cd/sector_area.js";
import { getSectorsAround, locateOnDisc } from "../../js/libs/cd/surface.js";
import { getFreeName, isNameOf } from "../../js/ui/common/dialog.js";
import { readDiscs, writeDisc } from "../../js/circuit/disc_files.js";
import { makeManifest } from "../../scripts/manifests.mjs";

// The table of disc types that the drive firmware checks real Wiremod discs against
function readFirmwareTypes() {
  const source = readFileSync(
    new URL("../../samples/expression2/alx_pc/cd/_main_.txt", import.meta.url),
    "utf8"
  );
  return source.split("local Info = table()").slice(1).map((block) => {
    const text = (key) => block.match(new RegExp(`Info\\["${key}",string\\] = "([^"]+)"`))?.[1];
    const number = (key) => Number(block.match(new RegExp(`Info\\["${key}",number\\] = (\\d+)`))?.[1]);
    return {
      type: text("type"),
      model: text("model"),
      precision: number("density"),
      sectors: number("raw_sectors"),
      tracks: number("raw_tracks"),
      firstTrack: number("first_track"),
      stacks: number("stacks"),
      available: Number(block.match(/local Sectors = (\d+)/)?.[1])
    };
  });
}

test("disc geometry matches the numbers the firmware knows from the game", () => {
  const types = readFirmwareTypes();
  assert.equal(types.length, 10);
  for (const type of types) {
    const iradius = type.type === "LaserDisc" ? 16 : 10;
    const disc = getDiscGeometry({ model: type.model, precision: type.precision, iradius });
    assert.equal(disc.sectors, type.sectors, `${type.type}: sectors`);
    assert.equal(disc.tracks, type.tracks, `${type.type}: tracks`);
    assert.equal(disc.firstUsable, type.firstTrack, `${type.type}: first track`);
    // Two-sided discs are read from below and from above, the others from below
    const [bottom, top] = DISC_SURFACE_Z.map(
      (z) => getSector(disc, getRawPosition(disc, [0, disc.radius - 1, z]))?.stack
    );
    assert.equal(bottom, 0, `${type.type}: lower side`);
    if (type.stacks === 2) assert.equal(top, 1, `${type.type}: upper side`);
  }
});

test("ALX PC sizes are the ones counted in the game and fit into the layout", () => {
  for (const type of readFirmwareTypes()) {
    const known = ALX_DISC_TYPES.find((entry) => entry.name === type.type);
    assert.equal(known.sectors, type.available, type.type);
    const { sectors, stacks } = getReachableSectors(getDiscGeometry(known.settings));
    assert.equal(stacks.length, type.stacks, `${type.type}: stacks`);
    assert.ok(known.sectors <= sectors * stacks.length, `${type.type}: more sectors than in the layout`);
  }
  const getSummary = (settings, name, written) =>
    getAlxDiscSummary(getDiscGeometry(settings), ALX_DISC_TYPES.find((entry) => entry.name === name) ?? null, written);
  assert.equal(
    getSummary({ precision: 2 }, "BDXL", 860),
    "Type: BDXL\nReal size: 1724 KB\nSectors: 862 (431 per stack), 2 KB each\nWritten: 1720 KB (860 sectors)"
  );
  assert.equal(
    getSummary({ precision: 8, iradius: 20 }),
    "Type: unknown\nReal size: up to 116 KB\nSectors: 58, 2 KB each"
  );
  // Of three stacks, the lower beam hits the middle one and the upper beam none
  assert.deepEqual(getReachableSectors(getDiscGeometry({ precision: 1 })).stacks, [1]);
  assert.equal(getReachableSectors(getDiscGeometry({ iradius: 90 })).sectors, 0);
});

test("sectors go around a track the same way as in ENT:Think()", () => {
  const disc = getDiscGeometry({ precision: 4, iradius: 10 });
  const at = (x, y) => getSector(disc, getRawPosition(disc, [x, y, 1]));
  assert.equal(sectorsOnTrack(5), 32);
  assert.equal(disc.trackSectors.get(3), sectorsOnTrack(2));
  // a = pi + atan2(x, y)
  assert.deepEqual(at(0, 22), { sector: Math.floor(3.1415926 * 5), track: 5, stack: 0 });
  assert.deepEqual(at(-22, 0), { sector: Math.floor((3.1415926 / 2) * 5), track: 5, stack: 0 });
  assert.deepEqual(at(22, 0), { sector: Math.floor(3.1415926 * 1.5 * 5), track: 5, stack: 0 });
  assert.equal(at(0, 7), null); // closer to the centre than the inner radius
});

test("disc settings have the limits of ENT:Setup()", () => {
  const settings = normalizeDiscSettings({ model: "?", precision: 900, iradius: -5, skin: 40, color: "red" });
  assert.deepEqual(settings, {
    model: "models/venompapa/wirecd_medium.mdl",
    precision: 64,
    iradius: 0,
    skin: 8,
    color: "#b4c0ca"
  });
  assert.equal(normalizeDiscSettings({ precision: 2.9 }).precision, 2);
  assert.match(getDiscSummary(getDiscGeometry({ precision: 2, iradius: 10 })), /Tracks: 17\nSectors: 797\nStacks: 2/);
});

test("ALX PC numbers the sectors along the tracks and then through the stacks", () => {
  for (const settings of [...ALX_DISC_TYPES.map((type) => type.settings), { precision: 5 }, { precision: 1 }]) {
    const disc = getDiscGeometry(settings);
    const type = findAlxDiscType(disc, getDiscGeometry);
    const { sectors, stacks } = getReachableSectors(disc);
    const count = type?.sectors ?? sectors * stacks.length;
    const keys = new Set();
    for (let number = 0; number < count; number += 1) {
      const place = getAlxSectorPlace(disc, type, number);
      assert.equal(getAlxSectorNumber(disc, type, place), number);
      keys.add(Object.values(place).join("."));
    }
    assert.equal(keys.size, count);
    for (const number of [-1, count]) assert.equal(getAlxSectorPlace(disc, type, number), null);
    const { places, stacks: used } = getAlxSectorPlaces(disc, type);
    assert.deepEqual([places.length, used], [count, stacks]);
    places.forEach((place, number) => assert.deepEqual(place, getAlxSectorPlace(disc, type, number)));
  }
  const bdxl = [getDiscGeometry({ precision: 2 }), ALX_DISC_TYPES.find((type) => type.name === "BDXL")];
  assert.deepEqual(getAlxSectorPlace(...bdxl, 431), { sector: 0, track: 5, stack: 1 });
  assert.equal(getAlxSectorNumber(...bdxl, { sector: 0, track: 13, stack: 0 }), null);
});

test("files of a real disc start at the cells that its directory names", () => {
  const url = new URL("../../samples/discs/Images.txt", import.meta.url);
  const [{ settings, memory }] = readDiscs(new Uint8Array(readFileSync(url)), "Images.txt");
  const disc = getDiscGeometry(settings);
  const type = findAlxDiscType(disc, getDiscGeometry);
  const read = (address) => {
    const { sector, track, stack } = getAlxSectorPlace(disc, type, Math.floor(address / 512));
    return memory.get(`${sector}.${track}.${stack}`)?.[address % 512] ?? 0;
  };
  const toText = (address, count) =>
    String.fromCharCode(...getCellBytes(read(address)).slice(0, count));
  assert.equal(toText(0, 3), "WCD");
  let pictures = 0;
  let last = 0;
  for (let entry = 14; entry < (read(12) & 0xffff); entry += 8) {
    if (toText(entry + 3, 3) !== "bmp") continue;
    pictures += 1;
    last = Math.max(last, read(entry + 7));
    assert.equal(toText(read(entry + 7), 2), "BM");
  }
  assert.ok(pictures > 3);
  assert.ok(last > 431 * 512, "one of them is on the second stack");
});

test("the files of WCD are found on every disc with data", () => {
  const read = (file) => {
    const [disc] = readDiscs(new Uint8Array(readFileSync(new URL(`../../samples/discs/${file}`, import.meta.url))), file);
    const geometry = getDiscGeometry(disc.settings);
    const { places, stacks } = getAlxSectorPlaces(geometry, findAlxDiscType(geometry, getDiscGeometry));
    return new SectorArea(disc, places, stacks.length);
  };
  // The root folder and three games, nothing after them
  const games = readDiscLayout(read("Games.txt"));
  assert.deepEqual(games.files, { starts: [14, 46, 50, 54], end: 58 });
  assert.deepEqual(games.parts.map(({ name, cell }) => [name, cell]), [
    ["Header", 0],
    ["/ (root folder)", 14],
    ["/bird.e2e", 46],
    ["/pong.e2e", 50],
    ["/snake.e2e", 54]
  ]);
  assert.deepEqual([13, 14, 49, 50, 58].map((cell) => games.describe(cell).replace(/^WCD ".+": /, "")), [
    "header",
    "/ (root folder)",
    "/bird.e2e",
    "/pong.e2e",
    "after the last file"
  ]);
  // Folders in folders
  const setup = readDiscLayout(read("ALX_OS_Setup.txt"));
  assert.ok(setup.parts.every(({ group }) => group === 'WCD "ALX OS Setup"'));
  assert.deepEqual(setup.parts.slice(4, 7).map(({ name, cell }) => [name, cell]), [
    ["/sources/", 54],
    ["/sources/cdburner.e2s", 2234],
    ["/sources/cmd.e2s", 2238]
  ]);
  assert.deepEqual(setup.parts.at(-1), { group: 'WCD "ALX OS Setup"', name: "After the last file", cell: 2262 });
  // Five pictures, a text and the rest of the last sector
  const area = read("In_memory_of_Roma.txt");
  const { starts, end } = readDiscLayout(area).files;
  assert.deepEqual([starts, end], [[14, 70, 142, 49564, 98986, 148408, 197830, 247252], 247252]);
  for (const start of starts.slice(2, -1)) assert.equal(area.read(start) & 0xffff, 0x4d42, "BM");
  // No file system, and one with a damaged folder
  const cells = [];
  const fake = { length: 512, read: (cell) => cells[cell] ?? 0 };
  assert.equal(readDiscLayout(fake), null);
  Object.assign(cells, { 12: 54, 13: 0x55cd000e, 14: 0x2e, 17: 0x10000000, 20: 160, 21: 14 });
  Object.assign(cells, { 28: 4000, 29: 100, 36: 8, 37: -5, 44: 0, 45: 60 });
  Object.assign(cells, { 46: 0x61, 49: 0x10000000, 52: 160, 53: 14 }); // the root folder in itself
  const damaged = readDiscLayout(fake);
  assert.deepEqual(damaged.files, { starts: [14], end: 54 });
  assert.deepEqual(damaged.parts.map(({ name }) => name), ["Header", "/ (root folder)", "/a/"]);
});

test("an image has the files of a disc at the places that its directory names", () => {
  const url = new URL("../../samples/discs/Images.txt", import.meta.url);
  const [disc] = readDiscs(new Uint8Array(readFileSync(url)), "Images.txt");
  const bytes = writeDisc(disc, "img");
  assert.equal(bytes.length, 1724 * 1024);
  const image = new DataView(bytes.buffer);
  const readCell = (cell) => image.getUint32(cell * 4, true);
  const toText = (from, count) => String.fromCharCode(...bytes.subarray(from, from + count));
  assert.equal(toText(0, 3), "WCD");
  assert.equal(toText(32, 11), "some images");
  let pictures = 0;
  for (let entry = 14; entry < (readCell(12) & 0xffff); entry += 8) {
    if (toText((entry + 3) * 4, 3) !== "bmp") continue;
    pictures += 1;
    const start = readCell(entry + 7) * 4;
    assert.equal(toText(start, 2), "BM");
    // The header of a picture has its size too
    assert.equal(image.getUint32(start + 2, true), readCell(entry + 6));
  }
  assert.ok(pictures > 3);
});

test("an image is loaded back on the disc that has its size", () => {
  const files = readdirSync(new URL("../../samples/discs/", import.meta.url)).filter((file) => file.endsWith(".txt"));
  for (const file of files) {
    const bytes = readFileSync(new URL(`../../samples/discs/${file}`, import.meta.url));
    const [disc] = readDiscs(new Uint8Array(bytes), file);
    const image = writeDisc(disc, "img");
    const [loaded] = readDiscs(image, "My_disc.IMG", ALX_DISC_TYPES);
    assert.equal(loaded.name, "My disc");
    assert.equal(loaded.note, "");
    const getName = ({ settings }) => findAlxDiscType(getDiscGeometry(settings), getDiscGeometry).name;
    assert.equal(getName(loaded), getName(disc), file);
    // The same bytes; only the sign of the numbers is not in an image
    assert.deepEqual(writeDisc(loaded, "img"), image);
    for (const [key, block] of loaded.memory) {
      assert.deepEqual(block, disc.memory.get(key).slice(0, block.length).map((value) => value >>> 0));
    }
  }
});

test("an image of another size goes on the nearest disc, templates count too", () => {
  const small = { name: "Tiny", settings: { model: ALX_DISC_TYPES[2].settings.model, precision: 8, iradius: 16 } };
  const huge = { name: "Archive", settings: { model: ALX_DISC_TYPES[0].settings.model, precision: 2, iradius: 10 } };
  const red = { name: "Red BD", settings: { ...ALX_DISC_TYPES[6].settings, color: "#ff0000", skin: 3 } };
  const load = (kb, blanks) => readDiscs(new Uint8Array(kb * 1024).fill(1), "x.img", blanks)[0];
  const get = (kb, templates = []) => load(kb, [...ALX_DISC_TYPES, ...templates]);

  assert.equal(get(800).settings.precision, 3);
  assert.equal(get(790).note, "The image has 790 KB, the nearest disc is BD, 800 KB.");
  assert.equal(get(790).memory.size, 395);
  // Of discs with one size the first is taken: a type, or the disc that is open in the window
  assert.equal(get(800, [red]).settings.skin, 0);
  assert.equal(load(800, [red, ...ALX_DISC_TYPES]).settings.skin, 3);

  assert.match(get(20).note, /CD, 36 KB/);
  assert.match(get(20, [small]).note, /Tiny, 26 KB/);

  assert.throws(() => get(1725), /1725 KB is not supported. The largest disc is BDXL, 1724 KB/);
  assert.match(get(1725, [huge]).note, /Archive/);
  assert.throws(() => get(0), /empty/);
});

test("an image has only what ALX PC can read", () => {
  const settings = normalizeDiscSettings({ precision: 2 });
  assert.throws(() => writeDisc({ name: "x", settings, memory: new Map() }, "iso"), /Unknown format/);
  const memory = new Map([["1.5.0", [-1, 1.5, 2 ** 32 + 5]], ["0.5.1", [7]], ["0.13.0", [8]], ["99.5.0", [9]]]);
  const image = new DataView(writeDisc({ name: "x", settings, memory }, "img").buffer);
  assert.deepEqual([0, 4, 8].map((at) => image.getUint32(2048 + at, true)), [4294967295, 1, 5]);
  assert.equal(image.getUint32(431 * 2048, true), 7);
  const geometry = getDiscGeometry(settings);
  const type = findAlxDiscType(geometry, getDiscGeometry);
  assert.deepEqual(getImageLosses(geometry, type, memory), { sectors: 2, numbers: 2 });
});

test("nothing can be read in the hole of a disc", () => {
  const getFirst = (precision, iradius) => {
    const disc = getDiscGeometry({ precision, iradius });
    return [disc.firstTrack, disc.firstUsable, ...getTrackEdges(disc, disc.firstUsable)];
  };
  assert.deepEqual(getFirst(1, 0), [0, 6, 6.5, 7]);
  assert.deepEqual(getFirst(2, 3), [1, 3, 6.5, 8]);
  assert.deepEqual(getFirst(6, 10), [1, 1, 6.5, 12]);
  assert.deepEqual(getFirst(16, 0), [0, 1, 16, 32]);
  assert.deepEqual(getFirst(2, 10), [5, 5, 10, 12]);
  assert.deepEqual(getTrackEdges(getDiscGeometry({ precision: 3 }), 11), [33, 35]);
  // Wiremod counts the sectors in the hole, the real size does not depend on them
  const [none, seven] = [0, 7].map((iradius) => getDiscGeometry({ precision: 1, iradius }));
  assert.ok(none.sectors > seven.sectors);
  assert.equal(getReachableSectors(none).sectors, getReachableSectors(seven).sectors + sectorsOnTrack(6));
});

test("the magnifier finds every sector it shows and few others", () => {
  for (const settings of [{ precision: 2 }, { precision: 4 }, { precision: 1, iradius: 0 }]) {
    const disc = { geometry: getDiscGeometry(settings) };
    const { radius: edge, firstUsable, lastUsable, sectors } = disc.geometry;
    for (const radius of [0.5, 7, 12, 21, 34]) {
      for (let angle = -7; angle < 7; angle += 0.37) {
        const reach = 3.3;
        const found = getSectorsAround(disc.geometry, { radius, angle, reach });
        const keys = new Set(found.map((spot) => spot.join(".")));
        assert.equal(keys.size, found.length, "no sector comes twice");
        for (let i = 0; i < 400; i += 1) {
          const far = reach * Math.sqrt((i + 0.5) / 400);
          const x = radius * Math.cos(angle) + far * Math.cos(i * 2.4);
          const y = radius * Math.sin(angle) + far * Math.sin(i * 2.4);
          const spot = locateOnDisc(disc, x, y, 0);
          if (spot.radius > edge || spot.track < firstUsable || spot.track > lastUsable) continue;
          assert.ok(keys.has(`${spot.sector}.${spot.track}`), `${JSON.stringify(spot)} is missing`);
        }
        if (radius > 20) assert.ok(found.length < sectors / 5);
      }
    }
  }
});

test("the data of a disc is packed without empty cells at the end", () => {
  const memory = new Map([["0.5.0", [7, 0, 9, 0, 0]], ["3.6.1", []]]);
  const sectors = JSON.parse(JSON.stringify(packSectors(memory)));
  assert.deepEqual(sectors, { "0.5.0": [7, 0, 9], "3.6.1": [] });
  assert.deepEqual(unpackSectors({ ...sectors, "1.2": [1], "1.2.3": 1 }), new Map(Object.entries(sectors)));
});

test("discs of a dupe from the game get their settings and data", () => {
  const createDisk = (info, mods) => ({
    Class: "gmod_wire_cd_disk",
    Model: "models/venompapa/wirecd_small.mdl",
    EntityMods: { WireDupeInfo: info, ...mods }
  });
  const dupe = {
    Entities: {
      5: { Class: "prop_physics" },
      7: createDisk({
        Precision: 2,
        IRadius: 10,
        Skin: 3,
        DiskMemory: { "3.6.1": 1, "0.5.0": 0, "4.6.1": 2 },
        DiskData0: { 2: -7, 511: 4084070876, 600: 1 },
        DiskData1: { 0: "text", 1: 8 },
        DiskData2: [5, 6] // JSON of the game has an array for the cells 1 and 2
      }),
      9: createDisk(
        { Precision: 16, IRadius: 10, DiskMemory: {} },
        { WireName: { name: "Painted" }, colour: { Color: { r: 255, g: 136, b: 0, a: 255 } } }
      ),
      11: createDisk({ Precision: 16 }, { colour: { Color: { r: 255, g: 255, b: 255, a: 255 } } })
    }
  };
  const bytes = new TextEncoder().encode(JSON.stringify(dupe));
  const [disc, painted, empty] = readDiscs(bytes, "My_backup.json");
  assert.equal(disc.name, "My backup");
  assert.deepEqual(disc.settings, {
    model: "models/venompapa/wirecd_small.mdl",
    precision: 2,
    iradius: 10,
    skin: 3,
    color: "#4a6fe0" // the colour of M-BDXL
  });
  const block = disc.memory.get("0.5.0");
  assert.deepEqual([block.length, block[0], block[2], block[511]], [512, 0, -7, 4084070876]);
  assert.deepEqual(disc.memory.get("3.6.1"), [0, 8]);
  assert.deepEqual(disc.memory.get("4.6.1"), [0, 5, 6]);
  assert.deepEqual([painted.name, painted.settings.color, painted.memory.size], ["Painted", "#ff8800", 0]);
  assert.deepEqual([empty.name, empty.settings.color], ["My backup 3", "#b4c0ca"]);

  const read = (text) => () => readDiscs(new TextEncoder().encode(text), "x.txt");
  assert.throws(read("{}"), /no CD Disks/);
  assert.throws(read("hello"), /not an AdvDupe2 file/);
});

test("a saved disc is a dupe for the game and gives the same disc", () => {
  const memory = new Map([["0.5.0", [7, 0, -0.5]], ["3.6.1", []], ["12.6.1", [0, 1]]]);
  const settings = normalizeDiscSettings({ precision: 2, skin: 3, color: "#123456" });
  const disc = { name: "Backup", settings, memory };
  for (const format of ["txt", "json"]) {
    assert.deepEqual(readDiscs(writeDisc(disc, format), "x"), [disc]);
  }

  const dupe = decodeDupe(writeDisc(disc, "txt"));
  // AdvDupe2.CheckValidDupe()
  const head = dupe.Entities[dupe.HeadEnt.Index];
  assert.ok(dupe.HeadEnt.Z && dupe.HeadEnt.Pos && dupe.Constraints);
  assert.ok(head.PhysicsObjects[0].Pos && head.PhysicsObjects[0].Angle);
  assert.deepEqual([head.Class, head.Precision, head.IRadius, head.Skin], ["gmod_wire_cd_disk", 2, 10, 3]);
  const { WireDupeInfo: info, WireName, colour } = head.EntityMods;
  assert.deepEqual(info.DiskMemory, { "0.5.0": 0, "3.6.1": 1, "12.6.1": 2 });
  assert.deepEqual([info.DiskData0, info.DiskData1, info.DiskData2], [{ 0: 7, 2: -0.5 }, {}, { 1: 1 }]);
  assert.equal(WireName.name, "Backup");
  assert.deepEqual(colour.Color, { r: 18, g: 52, b: 86, a: 255 });

  // The colour of the type is not laid over the skin
  const plain = { ...disc, settings: { ...settings, color: "#4a6fe0" } };
  const [entity] = Object.values(decodeDupe(writeDisc(plain, "txt")).Entities);
  assert.equal(entity.EntityMods.colour, undefined);
  assert.deepEqual(readDiscs(writeDisc(plain, "txt"), "x"), [plain]);
});

test("a name made of the title of a disc is told from a name of the user", () => {
  for (const taken of [[], ["BD"], ["BD", "BD 2"]]) assert.ok(isNameOf("BD", getFreeName("BD", taken)));
  for (const name of ["", "BDXL", "BD backup", "BD 2 old", "BD ", "My BD"]) assert.ok(!isNameOf("BD", name), name);
});

test("the list of discs with data agrees with the files", async () => {
  const folder = new URL("../../samples/discs/", import.meta.url);
  const list = await makeManifest(fileURLToPath(new URL("../../", import.meta.url)), "samples/discs/manifest.json");
  const files = readdirSync(folder).filter((file) => file !== "manifest.json");
  assert.deepEqual(list.map(({ file }) => file).sort(), files.sort());
  for (const { file, name, ...settings } of list) {
    const [disc] = readDiscs(readFileSync(new URL(file, folder)), file);
    assert.equal(disc.name, name);
    assert.deepEqual(disc.settings, settings);
    assert.ok(disc.memory.size > 0);
  }
});
