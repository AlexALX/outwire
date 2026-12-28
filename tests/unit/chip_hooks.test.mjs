// What a chip has started ends with it: when it is removed, uploaded again or resets itself.
import test from "node:test";
import assert from "node:assert/strict";
import { createProgram } from "../../js/expression2/base/program.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { Chip } from "../../js/expression2/chip/chip.js";

function setup() {
  const sounds = [];
  const registry = createCoreRegistry({
    sound: {
      play: (sound) => sounds.push(`play ${sound.path}`),
      stop: (sound) => sounds.push(`stop ${sound.path}`)
    }
  });
  const chip = new Chip(registry, { onError: (err) => assert.fail(err) });
  const upload = async (code) => chip.upload(await createProgram(code, registry));
  return { registry, chip, sounds, upload };
}

const SOUND = `if (first()) { soundPlay(1, 0, "loop.wav") }`;

test("sounds of a chip stop when it is removed or uploaded again", async () => {
  const { chip, sounds, upload } = setup();
  await upload(SOUND);
  assert.deepEqual(sounds, ["play loop.wav"]);
  await upload(SOUND);
  assert.deepEqual(sounds, ["play loop.wav", "stop loop.wav", "play loop.wav"]);
  chip.remove();
  assert.deepEqual(sounds.slice(3), ["stop loop.wav"]);
});

test("reset() takes the chip down and sets it up again", async () => {
  const { registry, chip, sounds, upload } = setup();
  await upload(`
@persist Removed:string Timers Ticks Log:gtable
${SOUND}
Log = gTable("log")
if (first() & !Log["resets", number]) { timer("again", 100), timer("old", 150), timer("lambda", 0.15, function() { Log["old", number] = 1 }), runOnTick(1) }
if (clk("again")) { Log["resets", number] = Log["resets", number] + 1, reset() }
if (clk("old")) { Timers++ }
if (tickClk()) { Ticks++ }
Removed = Log["removed", string]
event removed(Resetting:number) {
  Log["removed", string] = Log["removed", string] + "removed " + Resetting
}`);
  registry.world.clock.step(50);
  assert.equal(chip.vars.Ticks, 1);
  for (let i = 0; i < 4; i += 1) registry.world.clock.step(50);
  assert.equal(chip.vars.Removed, "removed 1");
  assert.deepEqual(sounds, ["play loop.wav", "stop loop.wav", "play loop.wav"]);
  // Neither the timers nor the ticks of the time before the reset
  assert.equal(chip.vars.Timers, 0);
  assert.equal(chip.vars.Ticks, 0);
});

test("a chip still gets events after reset()", async () => {
  const { registry, chip, upload } = setup();
  await upload(`
@persist Said:string G:gtable
G = gTable("events")
if (first()) { timer("again", 100) }
if (clk("again") & !G["reset", number]) { G["reset", number] = 1, reset() }
event chat(Player:entity, Message:string, Team:number) { Said = Message }`);
  for (let i = 0; i < 3; i += 1) registry.world.clock.step(50);
  registry.world.chat.say(registry.world.localPlayer, "hello");
  assert.equal(chip.vars.Said, "hello");
});

test("reset() in a timer starts with clean timer data", async () => {
  const { registry, chip, upload } = setup();
  await upload(`
@persist Clock:string G:gtable
G = gTable("clean")
if (first() & !G["reset", number]) { timer("again", 100) }
if (clk("again")) { G["reset", number] = 1, reset() }
if (G["reset", number]) { Clock = "[" + clkName() + "]" }`);
  for (let i = 0; i < 3; i += 1) registry.world.clock.step(50);
  assert.equal(chip.vars.Clock, "[]");
});

test("a chip is white after an upload and red after an error, and keeps how transparent it is", async () => {
  const registry = createCoreRegistry();
  const chip = new Chip(registry);
  const upload = async (code) => chip.upload(await createProgram(code, registry));
  const getLook = () => Object.values(chip.entity.color);
  await upload("");
  assert.deepEqual(getLook(), [255, 255, 255, 255]);
  await upload("entity():setColor(10, 20, 30, 40)");
  assert.deepEqual(getLook(), [10, 20, 30, 40]);
  await upload("");
  assert.deepEqual(getLook(), [255, 255, 255, 40]);
  await assert.rejects(upload('@strict\nsetColor(1, 2, 3) error("stop")'));
  assert.deepEqual(getLook(), [255, 0, 0, 255]);
});
