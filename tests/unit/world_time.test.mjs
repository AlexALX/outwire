// Everything that E2 waits for goes by the clock of the world, so the steps can follow each other at once
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

function setup(options) {
  const registry = createCoreRegistry(options);
  const { world } = registry;
  return {
    registry,
    world,
    run: (code) => createChip(code, registry),
    step(ms, times = 1) {
      for (let i = 0; i < times; i += 1) world.clock.step(ms);
    }
  };
}

test("sounds end after their duration in the time of the world", async () => {
  const log = [];
  const sound = {
    play: ({ key, path }) => log.push(`play ${key} ${path}`),
    fadeOut: ({ key }, seconds) => log.push(`fade ${key} ${seconds}`),
    stop: ({ key }) => log.push(`stop ${key}`)
  };
  const { run, step } = setup({ sound });
  await run(`if (first()) { soundPlay(1, 1, "a.wav", 0.5), soundPlay(2, 0, "b.wav") }`);
  step(100, 9);
  assert.deepEqual(log.splice(0), ["play 1 a.wav", "play 2 b.wav"]);
  step(100);
  assert.deepEqual(log.splice(0), ["fade 1 0.5"]);
  step(100, 5);
  assert.deepEqual(log.splice(0), ["stop 1"]);
});

test("a sound that replaces another one plays for its own duration", async () => {
  const log = [];
  const { run, step, world } = setup({ sound: { play: ({ path }) => log.push(path), stop: () => log.push("stop") } });
  await run(`if (first()) { soundPlay(1, 1, "a.wav"), timer("next", 500) } if (clk("next")) { soundPlay(1, 1, "b.wav") }`);
  step(100, 14);
  assert.deepEqual(log, ["a.wav", "stop", "b.wav"]);
  step(100);
  assert.deepEqual(log, ["a.wav", "stop", "b.wav", "stop"]);
  assert.equal(world.clock.timers.size, 0);
});

test("times that functions give are those of curtime()", async () => {
  const { run, step, world } = setup();
  step(1000);
  world.players.killPlayer(world.localPlayer);
  world.chat.say(world.localPlayer, "hello");
  const now = world.clock.nowSec();
  const chip = await run(`@outputs Times:array
Times = array(curtime(), entity():creationTime(), lastSaidWhen(), owner():lastSaidWhen(), lastDeathTime())`);
  assert.deepEqual(chip.vars.Times.slice(1), [now, now, now, now, now]);
});

test("reset() takes effect in the next tick, nothing executes the chip before", async () => {
  const { run, step } = setup();
  const chip = await run(`@inputs Go
@persist Runs Starts Data:gtable
Data = gTable("reset")
if (first()) { Data["starts", number] = Data["starts", number] + 1 }
Starts = Data["starts", number]
Runs++
if (Go) { reset() }`);
  const { context } = chip;
  chip.ports.setInput("Go", 1);
  chip.execute();
  assert.equal(chip.context, context);
  assert.equal(chip.vars.Runs, 2);
  chip.ports.setInput("Go", 0);
  step(15);
  assert.equal(chip.lastError, null);
  assert.deepEqual([chip.vars.Runs, chip.vars.Starts], [1, 2]);

  // A chip that got a new program in the meantime does not start twice
  chip.ports.setInput("Go", 1);
  chip.upload(chip.program);
  step(15);
  assert.deepEqual([chip.vars.Runs, chip.vars.Starts], [1, 3]);
});

test("data signals arrive in the next tick, answers in the one after it", async () => {
  const { run, step } = setup();
  const receiver = await run(`@persist Got
if (first()) { dsJoinGroup("g") } if (dsClk()) { Got = dsGetNumber(), dsSendDirect("answer", dsGetSender(), Got * 2) }`);
  const sender = await run(`@persist Answer
if (first()) { dsSend("n", "g", 3) } if (dsClk()) { Answer = dsGetNumber() }`);
  assert.deepEqual([receiver.vars.Got, sender.vars.Answer], [0, 0]);
  step(15);
  assert.deepEqual([receiver.vars.Got, sender.vars.Answer], [3, 0]);
  step(15);
  assert.deepEqual([receiver.vars.Got, sender.vars.Answer], [3, 6]);
});

test("data signals arrive although nothing waits between the steps", async () => {
  const { run, step } = setup();
  const receiver = await run(`@persist Got:string\nif (first()) { dsJoinGroup("g") } if (dsClk()) { Got += dsGetNumber() }`);
  await run(`@persist N\ninterval(100) if (!first()) { N++, dsSend("n", "g", N) }`);
  step(50, 7);
  assert.equal(receiver.vars.Got, "123");
});

/** Runs the loop of the clock in a time that the test makes itself. */
function setupLoop(options) {
  let nowMs = 1000;
  mock.method(performance, "now", () => nowMs);
  mock.timers.enable({ apis: ["setTimeout"] });
  const { clock, convars } = setup(options).world;
  const ticks = [];
  clock.onThink((deltaMs) => ticks.push(deltaMs));
  return {
    clock,
    convars,
    /** Something takes time in a tick or keeps the page busy. */
    spend(ms) {
      nowMs += ms;
    },
    pass(ms) {
      for (let i = 0; i < ms; i += 1) {
        nowMs += 1;
        mock.timers.tick(1);
      }
    },
    takeTicks: () => ticks.splice(0)
  };
}

function endLoop() {
  mock.timers.reset();
  mock.restoreAll();
}

test("the clock runs in ticks of the same length", (t) => {
  t.after(endLoop);
  const { clock, convars, pass, takeTicks } = setupLoop();
  assert.equal(clock.tickIntervalMs, 15);
  pass(100);
  assert.deepEqual(takeTicks(), [], "it does not run by itself");
  clock.start();
  clock.start();
  assert.equal(clock.isRunning, true);
  const startMs = clock.timeMs;
  pass(150);
  assert.deepEqual(takeTicks(), new Array(10).fill(15));
  assert.equal(clock.timeMs - startMs, 150);

  convars.set("e2js_tick_interval_ms", 50);
  pass(200);
  assert.ok(takeTicks().every((deltaMs) => deltaMs === 50));

  clock.stop();
  assert.equal(clock.isRunning, false);
  pass(200);
  assert.deepEqual(takeTicks(), []);
});

test("the clock catches up with ticks that came too late, but not after a long break", (t) => {
  t.after(endLoop);
  const { clock, pass, spend, takeTicks } = setupLoop();
  clock.start();
  spend(100);
  pass(20);
  assert.equal(takeTicks().length, 8, "120 ms are 8 ticks");
  spend(60_000);
  pass(15);
  const { length } = takeTicks();
  assert.ok(length >= 16 && length <= 18, `${length} ticks, not 4000`);
});

test("ticks that need more time than they last leave some for the page", (t) => {
  t.after(endLoop);
  const { clock, pass, spend, takeTicks } = setupLoop();
  clock.onThink(() => spend(20));
  clock.start();
  spend(100);
  pass(15);
  assert.equal(takeTicks().length, 2, "then the page has its turn");
  pass(1);
  assert.equal(takeTicks().length, 2, "the next ones follow soon");
});

test("the time that a tick takes does not delay the next one", (t) => {
  t.after(endLoop);
  const { clock, pass, spend, takeTicks } = setupLoop();
  clock.onThink(() => spend(10));
  clock.start();
  pass(15);
  assert.equal(takeTicks().length, 1);
  pass(4);
  assert.equal(takeTicks().length, 0);
  pass(1);
  assert.equal(takeTicks().length, 1);
});

test("a tick can stop the clock", (t) => {
  t.after(endLoop);
  const { clock, pass, spend, takeTicks } = setupLoop();
  clock.onThink(() => clock.stop());
  clock.start();
  spend(100);
  pass(100);
  assert.equal(takeTicks().length, 1);
});

test("a listener with an interval thinks in whole ticks", () => {
  const { step, world } = setup();
  const times = [];
  const stop = world.clock.onThink(() => times.push(world.clock.timeMs - startMs), 30.303);
  const startMs = world.clock.timeMs;
  step(15, 7);
  assert.deepEqual(times, [15, 45, 75, 105]);
  stop();
  step(15, 7);
  assert.equal(times.length, 4);
});
