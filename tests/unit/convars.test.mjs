import test from "node:test";
import assert from "node:assert/strict";
import { attachConVarConsole } from "../../js/ui/common/convar_console.js";
import { ConsoleLog, MAX_LINES } from "../../js/ui/common/console_log.js";
import { findSuggestions } from "../../js/ui/common/console_suggestions.js";
import { ConVarStore } from "../../js/world/convars.js";
import { attachMasterVolumeControl } from "../../js/ui/common/master_volume_control.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { getQuotas } from "../../js/expression2/chip/quotas.js";
import { createTestCircuit } from "./test_circuit.mjs";

/** The element with the lines of a console, as far as ConsoleLog uses it. */
function createLines() {
  return {
    children: [],
    get childElementCount() {
      return this.children.length;
    },
    get firstElementChild() {
      return { remove: () => this.children.shift() };
    },
    appendChild(child) {
      this.children.push(child);
    },
    replaceChildren(...children) {
      this.children = children;
    },
    closest: () => ({ scrollTop: 0, scrollHeight: 100 })
  };
}

/** An element of the page, as far as the console uses it. */
function createElement() {
  const handlers = {};
  const attributes = {};
  return {
    className: "",
    textContent: "",
    value: "",
    children: [],
    dataset: {},
    classList: { toggle() {} },
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
    dispatch: (type, event) => handlers[type]?.(event),
    setAttribute: (name, value) => {
      attributes[name] = value;
    },
    removeAttribute: (name) => delete attributes[name],
    getAttribute: (name) => attributes[name] ?? null,
    appendChild(child) {
      this.children.push(child);
    },
    replaceChildren(...children) {
      this.children = children;
    },
    after(...elements) {
      this.following = elements;
    },
    scrollIntoView() {},
    focus() {}
  };
}

/** The console of a page, and what the user does with it. */
function createConsole(convars) {
  const output = createLines();
  const form = createElement();
  const input = Object.assign(createElement(), { id: "input", parentElement: form });
  attachConVarConsole({ form, input, log: new ConsoleLog(output), convars });
  const [list] = form.children;
  return {
    input,
    output,
    list,
    historyBtns: input.following,
    getNames: () => (list.hidden ? [] : list.children.map(({ children: [name] }) => name.textContent)),
    type(text) {
      input.value = text;
      input.dispatch("input");
    },
    /** @returns {boolean} does the page do something with the key instead of the browser? */
    press(key, modifiers = {}) {
      let prevented = false;
      input.dispatch("keydown", {
        key,
        ...modifiers,
        preventDefault() {
          prevented = true;
        }
      });
      return prevented;
    },
    submit(text = input.value) {
      input.value = text;
      form.dispatch("submit", { preventDefault() {} });
    }
  };
}

/** @returns {() => void} takes the fakes away */
function fakeBrowser() {
  const { document, requestAnimationFrame, window } = globalThis;
  Object.assign(globalThis, {
    document: { createElement },
    window: { location: {} },
    requestAnimationFrame: (callback) => callback()
  });
  return () => Object.assign(globalThis, { document, requestAnimationFrame, window });
}

test("convars support typed values, console commands, and validation", () => {
  const convars = new ConVarStore();
  convars.define("sv_gravity", 600, { type: "number", min: 0 });
  convars.define("sv_label", "Local server");

  assert.equal(convars.executeCommand("sv_gravity"), "sv_gravity = 600");
  assert.equal(convars.executeCommand("sv_gravity 400"), "sv_gravity = 400");
  assert.equal(convars.executeCommand('sv_label "My local server"'), "sv_label = My local server");
  assert.equal(convars.get("sv_label"), "My local server");
  assert.match(convars.executeCommand("find gravity"), /sv_gravity = 400/);
  assert.throws(() => convars.executeCommand("sv_gravity invalid"), /Invalid number/);
  assert.throws(() => convars.executeCommand("sv_gravity -1"), /at least 0/);
  assert.throws(() => convars.executeCommand("missing_variable"), /Unknown command/);
  assert.equal(convars.getNumber("sv_label"), 0);
});

test("convars of the world and of E2 change what chips get", () => {
  const registry = createCoreRegistry();
  const { clock, convars } = registry.world;
  const context = { prf: 0, quotas: getQuotas(registry) };

  for (const name of [
    "wire_expression2_unlimited",
    "wire_expression2_quota_average",
    "wire_expression2_quotasoft",
    "wire_expression2_quotahard",
    "wire_expression2_quotatick",
    "wire_expression2_quotatime",
    "wire_expression2_maxsounds",
    "wire_expression2_sound_burst_max",
    "wire_expression2_sound_burst_rate",
    "volume",
    "sv_gravity",
    "sv_air_density",
    "sv_max_friction_mass",
    "sv_min_friction_mass",
    "sv_speed_limit",
    "sv_ang_speed_limit"
  ]) {
    assert.equal(convars.has(name), true, `expected convar ${name}`);
  }

  assert.equal(registry.functions["convar(s)"].fn(null, ["sv_gravity"]), "600");
  assert.equal(registry.functions["gravity()"].fn(null, []), 600);
  // wire_expression2_unlimited is on by default: fixed quotas, convars keep Wiremod defaults.
  assert.equal(convars.getNumber("wire_expression2_quotasoft"), 10000);
  assert.equal(registry.functions["softQuota()"].fn(context), 1000000);
  assert.equal(registry.functions["hardQuota()"].fn(context), 1000000);
  assert.equal(registry.functions["timeQuota()"].fn(context), -1);
  assert.equal(convars.getNumber("wire_expression2_maxsounds"), 128);
  assert.equal(convars.getNumber("wire_expression2_sound_burst_max"), 64);
  assert.equal(convars.getNumber("wire_expression2_sound_burst_rate"), 0);
  assert.equal(convars.getNumber("volume"), 1);

  convars.set("sv_gravity", 300);
  convars.set("wire_expression2_quotasoft", 2500);
  convars.set("e2js_tick_interval_ms", 80);

  assert.equal(registry.functions["gravity()"].fn(null, []), 300);
  assert.equal(registry.functions["convarnum(s)"].fn(null, ["sv_gravity"]), 300);
  assert.equal(registry.functions["softQuota()"].fn(context), 1000000);
  convars.set("wire_expression2_unlimited", 0);
  convars.set("wire_expression2_quotatime", 15000);
  assert.equal(registry.functions["softQuota()"].fn(context), 2500);
  assert.equal(registry.functions["hardQuota()"].fn(context), 100000);
  assert.equal(registry.functions["timeQuota()"].fn(context), 15);
  assert.equal(clock.tickIntervalMs, 80);
});

test("master volume slider and console share a persisted convar", () => {
  const convars = createCoreRegistry().world.convars;
  const handlers = new Map();
  const storageValues = new Map([["e2js_master_volume", "0.65"]]);
  const storage = {
    getItem: (key) => storageValues.get(key) ?? null,
    setItem: (key, value) => storageValues.set(key, value)
  };
  const eventTarget = {
    addEventListener: (type, handler) => handlers.set(type, handler),
    removeEventListener: (type) => handlers.delete(type)
  };
  const sliderHandlers = new Map();
  let sliderValue = "1";
  let sliderAssignments = 0;
  const slider = {
    get value() { return sliderValue; },
    set value(value) {
      sliderAssignments += 1;
      sliderValue = String(value);
    },
    addEventListener: (type, handler) => sliderHandlers.set(type, handler),
    removeEventListener: (type) => sliderHandlers.delete(type),
    setAttribute() {}
  };
  const output = { textContent: "" };

  const detach = attachMasterVolumeControl({
    slider,
    output,
    convars,
    storage,
    eventTarget
  });
  try {
    assert.equal(convars.getNumber("volume"), 0.65);
    assert.equal(slider.value, "0.65");
    assert.equal(output.textContent, "65%");

    slider.value = "0.4";
    const assignmentsBeforeInput = sliderAssignments;
    sliderHandlers.get("input")();
    assert.equal(convars.getNumber("volume"), 0.4);
    assert.equal(sliderAssignments, assignmentsBeforeInput);
    assert.equal(storageValues.get("e2js_master_volume"), "0.65");
    sliderHandlers.get("change")();
    assert.equal(storageValues.get("e2js_master_volume"), "0.4");

    convars.executeCommand("volume 0.25");
    assert.equal(slider.value, "0.25");
    assert.equal(output.textContent, "25%");

    handlers.get("storage")({ key: "e2js_master_volume", newValue: "0.8" });
    assert.equal(convars.getNumber("volume"), 0.8);
    assert.equal(slider.value, "0.8");
  } finally {
    detach();
  }
});

test("the volume convar updates the sound adapter master level", () => {
  const masterLevels = [];
  const registry = createCoreRegistry({
    sound: { setMasterVolume: (volume) => masterLevels.push(volume) }
  });

  assert.deepEqual(masterLevels, [1]);
  registry.world.convars.executeCommand("volume 0.35");
  assert.deepEqual(masterLevels, [1, 0.35]);
  assert.throws(() => registry.world.convars.executeCommand("volume 1.1"), /at most 1/);
});

test("registry server options initialize runtime convar defaults", () => {
  const registry = createCoreRegistry({ serverInfo: { gravity: 300 } });

  assert.equal(registry.world.convars.getNumber("sv_gravity"), 300);
  assert.equal(registry.functions["gravity()"].fn(null, []), 300);
});

test("buttons beside the console go through its history, for screens without arrow keys", () => {
  const convars = new ConVarStore();
  convars.define("sv_gravity", 600);
  const removeFakes = fakeBrowser();
  try {
    const { historyBtns: [older, newer], input, list, submit, type } = createConsole(convars);
    const areOff = () => [older.disabled, newer.disabled];
    assert.deepEqual(areOff(), [true, true]);
    submit("sv_gravity 500");
    submit("list");
    assert.deepEqual(areOff(), [false, true]);

    type("sv");
    assert.equal(list.hidden, false);
    older.dispatch("click");
    assert.deepEqual([input.value, list.hidden], ["list", true]);
    older.dispatch("click");
    assert.equal(input.value, "sv_gravity 500");
    assert.deepEqual(areOff(), [true, false]);
    newer.dispatch("click");
    newer.dispatch("click");
    assert.equal(input.value, "sv", "what was typed before");
    assert.deepEqual(areOff(), [false, true]);
  } finally {
    removeFakes();
  }
});

test("console input restores drafts and navigates command history", () => {
  const convars = new ConVarStore();
  convars.define("sv_gravity", 600);
  const removeFakes = fakeBrowser();

  try {
    const { input, output, press, submit } = createConsole(convars);
    submit("sv_gravity 500");
    submit("list");
    input.value = "unfinished command";

    assert.equal(press("ArrowUp"), true);
    assert.equal(input.value, "list");
    assert.equal(press("ArrowUp"), true);
    assert.equal(input.value, "sv_gravity 500");
    press("ArrowDown");
    assert.equal(input.value, "list");
    press("ArrowDown");
    assert.equal(input.value, "unfinished command");
    assert.equal(output.children[0].textContent, "> sv_gravity 500");
    assert.match(output.children[1].textContent, /sv_gravity = 500/);

    submit("no_such_command");
    assert.match(output.children.at(-1).className, /convar-console-error/);
    submit("clear");
    assert.deepEqual(output.children, [], "the command itself is not there either");

    let reloads = 0;
    window.location.reload = () => {
      reloads += 1;
    };
    submit("restart");
    assert.equal(reloads, 1);
    assert.equal(input.value, "", "browsers may keep the text of an input when they reload a page");
    assert.match(convars.executeCommand("help"), /\bclear\b/);
  } finally {
    removeFakes();
  }
});

test("names are suggested by their beginning, and then by any part of them", () => {
  const convars = new ConVarStore();
  convars.define("sv_gravity", 600, { description: "Pull of the world" });
  convars.define("sv_speed_limit", 3500);
  convars.define("wire_sv_test", true);
  const getNames = (typed) => findSuggestions(typed, convars).map(({ name }) => name);

  assert.deepEqual(getNames("sv_"), ["sv_gravity", "sv_speed_limit", "wire_sv_test"]);
  assert.deepEqual(getNames("  SV_G"), ["sv_gravity"]);
  assert.deepEqual(getNames("li"), ["list", "sv_speed_limit"]);
  assert.deepEqual(getNames(""), []);
  assert.deepEqual(getNames("nothing"), []);
  assert.deepEqual(getNames("sv_gravity 4"), [], "a value is typed");
  assert.deepEqual(getNames("list"), [], "there is nothing to add");
  assert.deepEqual(findSuggestions("sv_gravity", convars), [
    { name: "sv_gravity", value: "600", description: "Pull of the world" }
  ]);
});

test("keys choose a suggestion, and without a list they show earlier commands", () => {
  const convars = new ConVarStore();
  convars.define("sv_gravity", 600);
  convars.define("sv_speed_limit", 3500);
  const removeFakes = fakeBrowser();
  try {
    const { getNames, input, list, output, press, submit, type } = createConsole(convars);
    submit("help");
    assert.equal(press("Tab"), false, "without a list it goes to the next field");

    type("sv");
    assert.deepEqual(getNames(), ["sv_gravity", "sv_speed_limit"]);
    assert.equal(input.getAttribute("aria-expanded"), "true");
    const seen = ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp"].map((key) => {
      assert.equal(press(key), true);
      return input.value;
    });
    assert.deepEqual(seen, ["sv_gravity", "sv_speed_limit", "sv", "sv_speed_limit"]);
    assert.deepEqual(getNames().length, 2, "the list stays while it is used");
    submit();
    assert.equal(output.children.at(-1).textContent, "sv_speed_limit = 3500");
    assert.equal(list.hidden, true);

    type("sv");
    press("ArrowDown");
    press("Escape");
    assert.deepEqual([input.value, list.hidden], ["sv", true]);
    press("ArrowUp");
    assert.equal(input.value, "sv_speed_limit", "the last command");
    press("ArrowUp");
    assert.equal(input.value, "help");

    type("sp");
    assert.equal(press("Tab", { shiftKey: true }), false);
    assert.equal(press("Tab"), true);
    assert.deepEqual([input.value, list.hidden], ["sv_speed_limit ", true]);

    type("sv_g");
    list.dispatch("click", { target: { closest: () => list.children[0] } });
    assert.deepEqual([input.value, list.hidden], ["sv_gravity ", true]);
    type("sv");
    input.dispatch("blur");
    assert.equal(list.hidden, true);
  } finally {
    removeFakes();
  }
});

test("the console and the lists of a chip keep only the newest lines", () => {
  const output = createLines();
  const removeFakes = fakeBrowser();
  try {
    const log = new ConsoleLog(output);
    const chip = { colorLogs: [], logs: [] };
    const print = (text) => {
      chip.logs.push(text);
      chip.colorLogs.push({ text });
    };
    const show = () => {
      for (const { text } of log.takePrinted(chip)) log.add({ className: "line", text });
    };

    for (let i = 1; i <= MAX_LINES + 10; i++) {
      print(`line ${i}`);
      show();
    }
    assert.equal(output.children.length, MAX_LINES);
    assert.equal(output.children[0].textContent, "line 11");
    assert.equal(output.children.at(-1).textContent, `line ${MAX_LINES + 10}`);
    assert.deepEqual([chip.logs.length, chip.colorLogs.length], [MAX_LINES, MAX_LINES]);

    log.clear();
    show();
    assert.equal(output.children.length, 0, "what was shown does not come back");
    print("after");
    show();
    assert.deepEqual(output.children.map(({ textContent }) => textContent), ["after"]);

    for (let i = 1; i <= MAX_LINES * 2; i++) print(`many ${i}`);
    assert.equal(log.takePrinted(chip).length, MAX_LINES);
  } finally {
    removeFakes();
  }
});

test("prints are not lost after sounds, which are only in the list without colors", () => {
  const removeFakes = fakeBrowser();
  try {
    const log = new ConsoleLog(createLines());
    const chip = { colorLogs: [], logs: ["sound 1", "sound 2"] };
    assert.deepEqual(log.takePrinted(chip), ["sound 1", "sound 2"]);
    chip.logs.push("print");
    chip.colorLogs.push({ text: "print" });
    assert.deepEqual(log.takePrinted(chip), [{ text: "print" }]);
  } finally {
    removeFakes();
  }
});

test("a chip tells about every print, also when the page has removed old ones", async () => {
  const { world, spawnChip, step } = createTestCircuit();
  const entity = await spawnChip("@name Printer\nrunOnTick(1)\nif (tickClk()) { printColorC(\"tick\") }");
  let events = 0;
  world.subscribe(({ type }) => {
    if (type !== "entity:console") return;
    events += 1;
    entity.chip.logs.splice(0, entity.chip.logs.length - 2);
    entity.chip.colorLogs.splice(0, entity.chip.colorLogs.length - 2);
  });
  for (let i = 0; i < 10; i++) step();
  assert.equal(events, 10);
});
