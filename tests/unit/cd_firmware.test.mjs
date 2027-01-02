// Runs the unchanged samples/expression2/alx_pc/CD_Drive.txt on the ready-made CD drives.
import test from "node:test";
import assert from "node:assert/strict";
import { createSetup } from "./test_drive.mjs";

const DRIVES = [
  ["Mini-BD-ROM", [[0, 3, 0], [20, 6, 0], [7, 4, 0]]],
  ["LaserDisc-CD-RW", [[0, 1, 0], [30, 5, 0], [9, 2, 0]]],
  ["BDXL-RE", [[0, 5, 0], [90, 16, 0], [40, 9, 1], [3, 5, 1]]]
];

for (const hydraulics of [false, true]) {
  for (const [name, places] of DRIVES) {
    test(`${name} writes and reads a disc ${hydraulics ? "with hydraulics" : "with setPos"}`, async () => {
      const setup = await createSetup(name, { hydraulics });
      const { world, drive, disc, read, send, transfer, step } = setup;
      await send(1, () => read("Types") > 0, 5);
      assert.equal(read("Types"), 10);

      assert.equal(drive.insertDisc(disc, world), "");
      await step(5);
      assert.ok(read("NewDisc") > 0);

      if (hydraulics) drive.unfreezeRays();
      const seconds = await send(2, () => read("Status") !== "", 120);
      assert.equal(read("Status"), "OK", `after ${seconds} s`);

      for (const [i, place] of places.entries()) {
        const ray = drive.layout.rays[place[2]];
        ray.writeCell(512, 1000 + i);
        ray.writeCell(512 + 511, 2000 + i);
        await transfer(4, place);
      }
      assert.equal(disc.readSector(...places[0])[0], 1000);
      for (const [i, place] of places.entries()) {
        const ray = drive.layout.rays[place[2]];
        await transfer(3, place);
        assert.equal(ray.readCell(512), 1000 + i);
        assert.equal(ray.readCell(512 + 511), 2000 + i);
      }
    });
  }
}

test("the firmware reports the state of the drive like in the game", async () => {
  const { world, drive, disc, read, send, step } = await createSetup("Mini-BD-ROM");
  const start = async () => {
    await send(2, () => read("Status") !== "", 60);
    return read("Status");
  };
  assert.match(await start(), /No disc inserted/);

  await step(40);
  drive.insertDisc(disc, world);
  await step(10);
  // The gear does not touch the holder: nothing turns the disc, but the gear itself runs
  const records = drive.getPartRecords(world);
  const gear = records.find((record) => record.label === "Gear");
  gear.config.pos[2] -= 20;
  await drive.setParts(records, world);
  await send(2, () => read("Status") !== "", 20);
  assert.notEqual(read("Status"), "OK");
});

test("a drive refuses a disc type that it does not support", async () => {
  const { world, drive, disc, read, send, step } = await createSetup("LaserDisc-CD-RW", {
    discType: "DVD"
  });
  assert.equal(drive.insertDisc(disc, world), "");
  await step(5);
  await send(2, () => read("Status") !== "", 60);
  assert.match(read("Status"), /Unsupported disc/);
});

test("one disc right after another waits for the CD Lock, so the firmware sees the drive without one", async () => {
  const { world, drive, disc, read, send, step } = await createSetup("Mini-BD-ROM");
  const other = await world.spawnEntity("gmod_wire_cd_disk", { config: disc.config });
  assert.equal(drive.insertDisc(disc, world), "");
  assert.equal(drive.lockWait, 0, "nothing was in the drive");
  await step(5);
  await send(2, () => read("Status") !== "", 60);
  assert.deepEqual([read("Status"), read("NewDisc"), read("NoDisc")], ["OK", 1, 0]);

  drive.ejectDisc(world);
  assert.equal(drive.insertDisc(other, world), "");
  const shown = [], covers = [];
  for (let i = 0; i < 50; i += 1) {
    const [title, details] = drive.getStatus();
    if (shown.at(-1) !== details) shown.push(details);
    assert.ok(title.length > 0);
    assert.equal(drive.getScene().ghost, drive.lockWait ? other : null);
    const cover = drive.getCover()?.sign ?? "";
    if (covers.at(-1) !== cover) covers.push(cover);
    assert.equal(drive.getSceneActions()[0].disabled, drive.lockWait > 0, "Insert Disc");
    await step();
    if (i === 10) assert.deepEqual([read("NoDisc"), read("NewDisc"), other.lock], [1, 1, null], "ALX OS forgets the old files now");
  }
  assert.deepEqual(shown.slice(0, 3), ["Goes into the drive in 2...", "Goes into the drive in 1...", "The disc is in the drive"]);
  assert.deepEqual(covers.slice(0, 3), ["2", "1", "✓"]);
  assert.deepEqual([read("NoDisc"), read("NewDisc"), other.lock?.disk], [1, 2, other]);
  await send(2, () => read("Status") !== "", 60);
  assert.equal(read("Status"), "OK");

  // "Eject" while a disc waits: the drive stays empty
  drive.ejectDisc(world);
  drive.insertDisc(disc, world);
  await step(5);
  assert.equal(drive.getCover().sign, "2");
  assert.equal(drive.ejectDisc(world), disc);
  await step(60);
  assert.deepEqual([drive.getCover(), drive.disc, disc.lock, disc.hostNodeId, read("NewDisc"), read("NoDisc")], [null, null, null, null, 2, 2]);
});
