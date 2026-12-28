import test from "node:test";
import assert from "node:assert/strict";
import { ReteWorldView } from "../../js/ui/nodes/rete_adapter.js";

// Minimal Rete editor stand-in: async connection ops that run the pipe like Rete does.
function createFakeEditor() {
  const nodes = new Map();
  const connections = new Map();
  const pipes = [];
  const gates = [];
  let seq = 1;

  const runPipe = (context) => {
    for (const fn of pipes) fn(context);
  };
  const waitGate = () => new Promise((resolve) => gates.push(resolve));

  return {
    gates,
    holdAdds: false,
    addPipe(fn) { pipes.push(fn); },
    runPipe,
    getNode: (id) => nodes.get(id) ?? null,
    getConnections: () => Array.from(connections.values()),
    addNode(id, inputs, outputs) {
      nodes.set(id, {
        id,
        inputs: Object.fromEntries(inputs.map((n) => [n, {}])),
        outputs: Object.fromEntries(outputs.map((n) => [n, {}]))
      });
    },
    async addConnection(conn) {
      if (this.holdAdds) await waitGate();
      const c = { ...conn, id: `c${seq++}` };
      connections.set(c.id, c);
      runPipe({ type: "connectioncreated", data: c });
    },
    async removeConnection(id) {
      await Promise.resolve();
      const c = connections.get(id);
      if (!c) throw new Error("cannot find connection");
      connections.delete(id);
      runPipe({ type: "connectionremoved", data: c });
    },
    async removeNode(id) {
      await Promise.resolve();
      nodes.delete(id);
    }
  };
}

function createView() {
  const editor = createFakeEditor();
  const calls = { connect: [], disconnect: [] };
  const world = {
    wires: new Map(),
    connect: (...args) => calls.connect.push(args),
    disconnect: (id) => calls.disconnect.push(id)
  };
  const view = Object.create(ReteWorldView.prototype);
  Object.assign(view, {
    editor,
    world,
    entityToReteId: new Map(),
    reteToEntityId: new Map(),
    cardEls: new Map(),
    _nodeQueues: new Map(),
    selectedIds: new Set(),
    _wireEventsSuppressed: 0,
    _wireSyncPromise: null,
    _wireSyncQueued: false,
    _removeDuplicateCards() {},
    _scheduleRedrawWires() {}
  });
  view._bindReteEvents();

  const addEntity = (entityId, inputs, outputs) => {
    const reteId = `r_${entityId}`;
    editor.addNode(reteId, inputs, outputs);
    view.entityToReteId.set(entityId, reteId);
    view.reteToEntityId.set(reteId, entityId);
  };
  const addWire = (fromId, fromPort, toId, toPort) => {
    const id = `${fromId}.${fromPort}->${toId}.${toPort}`;
    world.wires.set(id, { id, fromId, fromPort, toId, toPort });
  };
  return { view, editor, world, calls, addEntity, addWire };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("finishing a node removal does not re-enable wire events during a running sync", async () => {
  const { view, editor, calls, addEntity, addWire } = createView();
  addEntity("a", [], ["Out"]);
  addEntity("b", ["In"], []);
  addEntity("c", ["In"], []);
  addWire("a", "Out", "b", "In");

  editor.holdAdds = true;
  const sync = view.syncConnectionsFromWorld();
  await tick();

  // Node "c" is removed while the sync is still waiting inside addConnection.
  await view._removeEntityNodeNow("c");

  // Any Rete connection event fired now belongs to the sync and must not reach the world.
  editor.runPipe({ type: "connectionremoved", data: { source: "r_a", sourceOutput: "Out", target: "r_b", targetInput: "In" } });
  assert.deepEqual(calls.disconnect, []);

  editor.holdAdds = false;
  for (const release of editor.gates.splice(0)) release();
  await sync;

  assert.equal(view._wireEventsSuppressed, 0);
  assert.deepEqual(calls.connect, []);
  assert.deepEqual(calls.disconnect, []);
  assert.equal(editor.getConnections().length, 1);

  // Once everything is idle, user edits reach the world again.
  editor.runPipe({ type: "connectionremoved", data: { source: "r_a", sourceOutput: "Out", target: "r_b", targetInput: "In" } });
  assert.deepEqual(calls.disconnect, ["a.Out->b.In"]);
});

test("sync requested while another sync runs is queued, not dropped", async () => {
  const { view, editor, addEntity, addWire } = createView();
  addEntity("a", [], ["Out", "Out2"]);
  addEntity("b", ["In", "In2"], []);
  addWire("a", "Out", "b", "In");

  editor.holdAdds = true;
  const first = view.syncConnectionsFromWorld();
  await tick();

  addWire("a", "Out2", "b", "In2");
  const second = view.syncConnectionsFromWorld();
  assert.equal(second, first);

  editor.holdAdds = false;
  while (editor.gates.length) {
    for (const release of editor.gates.splice(0)) release();
    await tick();
  }
  await second;

  const keys = editor.getConnections().map((c) => `${c.sourceOutput}->${c.targetInput}`).sort();
  assert.deepEqual(keys, ["Out->In", "Out2->In2"]);
  assert.equal(view._wireEventsSuppressed, 0);
});
