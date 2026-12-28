// The window that covers the page while it works on something long.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { importBlueprint } from "../../js/circuit/blueprint.js";
import { BusyWindow } from "../../js/ui/common/busy_window.js";
import { createTestCircuit } from "./test_circuit.mjs";

let dialogs = [];

/** A <dialog>, as far as the window uses it. */
function createFakeDialog() {
  const classes = new Set(), parts = { strong: {}, progress: {} };
  const dialog = {
    isOpen: false,
    parts,
    classList: { add: (name) => classes.add(name) },
    get isShown() { return classes.has("is-shown"); },
    setAttribute() {},
    addEventListener() {},
    querySelector: (selector) => parts[selector],
    showModal() { this.isOpen = true; },
    close() { this.isOpen = false; },
    remove() { dialogs = dialogs.filter((other) => other !== this); }
  };
  return dialog;
}

beforeEach(() => {
  dialogs = [];
  globalThis.requestAnimationFrame = (callback) => setTimeout(callback);
  globalThis.document = { createElement: createFakeDialog, body: { appendChild: (dialog) => dialogs.push(dialog) } };
});

test("the page is covered at once and until the last work is done", async () => {
  const busy = new BusyWindow();
  const done = busy.run({ title: 'Inserting "PC"...' }, async () => {
    assert.equal(await busy.run({ title: "Pasting..." }, async () => 5), 5);
    assert.equal(dialogs[0].isOpen, true, "only the inner work is over");
    return 7;
  });
  assert.equal(dialogs.length, 1);
  assert.deepEqual([dialogs[0].isOpen, dialogs[0].isShown, dialogs[0].parts.strong.textContent], [true, false, 'Inserting "PC"...']);
  assert.equal(await done, 7);
  assert.equal(dialogs.length, 0);
});

test("the clicks that came meanwhile get to the window before it closes", async () => {
  const busy = new BusyWindow();
  let isCovered = null;
  await busy.run({ title: "Long" }, async () => {
    setTimeout(() => { isCovered = dialogs.length === 1; }); // as an event that waits for its turn
  });
  assert.equal(isCovered, true);
});

test("an error closes it too, and it can be used again", async () => {
  const busy = new BusyWindow();
  await assert.rejects(busy.run({ title: "Broken" }, async () => { throw new Error("no file"); }), /no file/);
  assert.equal(dialogs.length, 0);
  await busy.run({ title: "Again" }, async () => {
    await busy.show();
    assert.equal(dialogs[0].isShown, true);
  });
  assert.equal(dialogs.length, 0);
  await busy.show(); // nothing runs, as after an undo with few nodes
  await busy.setProgress(1, 2);
});

test("an import says how far it is and waits for the page after each step", async () => {
  const { world } = createTestCircuit();
  const button = (id) => ({ id, className: "gmod_wire_button", config: {} });
  const steps = [];
  let isWaiting = false;
  await importBlueprint(world, { entities: [button("a"), button("b"), { id: "c", className: "no_such_class" }], wires: [] }, {
    onProgress: async (done, total) => {
      assert.equal(isWaiting, false);
      isWaiting = true;
      await new Promise((resolve) => setTimeout(resolve));
      isWaiting = false;
      steps.push([done, total, world.entities.size]);
    }
  });
  assert.deepEqual(steps, [[1, 6, 1], [2, 6, 2], [3, 6, 2], [4, 6, 2], [5, 6, 2]]);
});
