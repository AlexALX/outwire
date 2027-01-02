// DHDDs, Plugs and Sockets while the original code of Wiremod runs, js/wiremod/lua_part.js. It needs `npm run fetch-wire`, without its files only the code of
// this project is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { createLuaCircuit, NO_WIREMOD } from "./test_wiremod.mjs";

const out = (ent, name) => ent.outputs.get(name).value;
const [PLUG, SOCKET, DHDD] = ["gmod_wire_plug", "gmod_wire_socket", "gmod_wire_dhdd"];

/** The same test for the code of this project and for that of Wiremod. */
function testBoth(name, run) {
  for (const isLua of [false, true]) {
    test(`${name}, ${isLua ? "the original code" : "this project"}`, { skip: isLua && NO_WIREMOD }, async (t) => {
      const circuit = createLuaCircuit(t, { isLua });
      await circuit.chip("@outputs Out\nOut = 1"); // Lua has started after it
      await run({ ...circuit, isLua });
      assert.deepEqual(circuit.problems, []);
    });
  }
}

const getWelds = (world) => world.constraintGraph.constraints.filter(({ type }) => type === "Weld").length;

testBoth("a DHDD keeps cells of chips and of the windows", async ({ world, chip, step, isLua }) => {
  const dhdd = await world.spawnEntity(DHDD, { config: { wirelinkOutput: true } });
  assert.equal(Boolean(dhdd.original), isLua);
  assert.deepEqual([[...dhdd.inputs.keys()], [...dhdd.outputs.keys()]], [["Data", "Clear", "AllowWrite"], ["Memory", "Size", "Wirelink"]]);
  const reader = await chip("@inputs Wl:wirelink Memory:array\n@outputs A B Count\nWl[5] = 7\nA = Wl[5], B = Wl[9], Count = Memory[9, number]");
  world.connect(dhdd.id, "Wirelink", reader.id, "Wl");
  step(20);
  assert.deepEqual([out(reader, "A"), dhdd.memory.get(5), out(dhdd, "Size"), dhdd.readCell(5)], [7, 7, 6, 7]);

  // A window
  dhdd.setCell(9, 1.5);
  world.connect(dhdd.id, "Memory", reader.id, "Memory");
  step(20);
  assert.deepEqual([out(reader, "B"), out(reader, "Count"), out(dhdd, "Size")], [1.5, 1.5, 10]);
  dhdd.writeCell(9, 0);
  assert.equal(dhdd.memory.has(9), false);
  assert.deepEqual([dhdd.readCell(-1), dhdd.readCell(262144), dhdd.writeCell(262144, 1)], [0, 0, false]);
  dhdd.replaceMemory(new Map([[3, 4]]));
  step(20);
  assert.deepEqual([dhdd.readCell(3), dhdd.readCell(5), out(dhdd, "Size")], [4, 7, 6]); // the chip has written its cell again
});

testBoth("a DHDD gets other data and can be locked", async ({ world, step }) => {
  const dhdd = await world.spawnEntity(DHDD);
  dhdd.setInput("Data", [undefined, 11, 22], world);
  step(20);
  assert.deepEqual([[...dhdd.memory], out(dhdd, "Size")], [[[1, 11], [2, 22]], 3]);
  dhdd.setInput("AllowWrite", 0, world);
  dhdd.writeCell(1, 5);
  dhdd.setInput("Data", [1], world);
  assert.deepEqual([dhdd.readCell(1), dhdd.buildDupeInfo().DHDD], [11, { Memory: { 1: 11, 2: 22 }, AllowWrite: false }]);
  dhdd.setInput("Clear", 1, world);
  step(20);
  assert.deepEqual([dhdd.memory.size, out(dhdd, "Size")], [0, 0]);
  dhdd.applyDupeInfo({ ROM: true, DHDD: { Memory: { 0: 3, 7: 8 }, AllowWrite: true } });
  step(20);
  assert.deepEqual([dhdd.readCell(7), out(dhdd, "Size"), dhdd.writeCell(1, 2), dhdd.readCell(1)], [8, 8, true, 2]);
});

testBoth("a plug and a socket pass on values and cells until they come apart", async ({ world, step, isLua }) => {
  const [socket, plug] = [await world.spawnEntity(SOCKET), await world.spawnEntity(PLUG)];
  const places = JSON.stringify([socket.pos, plug.pos]);
  plug.setInput("B", 5, world);
  step(400);
  assert.equal(getWelds(world), 0, "only the page connects them");
  const link = world.linkPlug(socket.id, plug.id);
  assert.ok(link);
  socket.setInput("H", 6, world);
  assert.deepEqual([out(socket, "B"), out(plug, "H"), getWelds(world)], [5, 6, isLua ? 1 : 0]);
  assert.equal(JSON.stringify([socket.pos, plug.pos]), places);
  assert.deepEqual([plug.writeCell(3, 30), socket.writeCell(4, 40)], [true, true]);
  assert.deepEqual([socket.readCell(3), plug.readCell(4), plug.readCell(3)], [30, 40, 0]);

  world.unlinkPlug(link.id);
  assert.deepEqual([out(socket, "B"), out(plug, "H"), socket.readCell(3), plug.writeCell(1, 1), getWelds(world)], [0, 0, 0, false, 0]);
  step(200);
  assert.deepEqual([socket.linkedPlugId, plug.linkedSocketId], [null, null]);
  socket.cooldownUntil = 0;
  assert.ok(world.linkPlug(socket.id, plug.id), "at once again");
  assert.equal(out(socket, "B"), 5);
  world.removeEntity(plug.id);
  step();
  assert.deepEqual([socket.linkedPlugId, out(socket, "B"), getWelds(world)], [null, 0, 0]);
});

testBoth("one side of a plug can be an array", async ({ world }) => {
  const [socket, plug] = [await world.spawnEntity(SOCKET, { config: { arrayInput: true } }), await world.spawnEntity(PLUG)];
  plug.setInput("B", 5, world);
  world.linkPlug(socket.id, plug.id);
  assert.deepEqual([out(socket, "Out")[1], out(socket, "Out")[2]], [0, 5]);
  socket.setInput("In", [undefined, 1, 2], world);
  assert.deepEqual([out(plug, "A"), out(plug, "B")], [1, 2]);
  plug.updateConfig({ arrayInput: true }, world);
  assert.deepEqual([[...plug.inputs.keys()], [...plug.outputs.keys()]], [["In"], ["Out"]]);
  socket.setInput("In", [undefined, 8, 9], world);
  assert.deepEqual([out(plug, "Out")[1], out(plug, "Out")[2]], [8, 9]);
});

testBoth("values and cells go through a cable and through a cord", async ({ world }) => {
  const sockets = [await world.spawnEntity(SOCKET), await world.spawnEntity(SOCKET)];
  const plugs = await world.cables.create({ x: 0, y: 0 });
  sockets.forEach((socket, i) => world.linkPlug(socket.id, plugs[i].id));
  sockets[0].setInput("A", 3, world);
  sockets[1].setInput("C", 4, world);
  assert.deepEqual([out(sockets[1], "A"), out(sockets[0], "C")], [3, 4]);
  sockets[0].writeCell(10, 99);
  assert.equal(sockets[1].readCell(10), 99);
  world.unlinkPlugBySocketId(sockets[0].id);
  assert.deepEqual([out(sockets[1], "A"), sockets[1].readCell(10)], [0, 0]);

  const [corded, cordPlug] = await world.cables.createCord({ x: 0, y: 500 });
  sockets[0].cooldownUntil = 0;
  world.linkPlug(sockets[0].id, cordPlug.id);
  corded.setInput("D", 12, world);
  assert.deepEqual([out(sockets[0], "D"), out(corded, "A")], [12, 3]);
  corded.writeCell(1, 21);
  sockets[0].writeCell(2, 22);
  assert.deepEqual([sockets[0].readCell(1), corded.readCell(2)], [21, 22]);
});

test("a chip that breaks the weld pulls the plug out", { skip: NO_WIREMOD }, async (t) => {
  const { world, chip, step, problems } = createLuaCircuit(t);
  const [socket, plug] = [await world.spawnEntity(SOCKET, { config: { entityOutput: true } }), await world.spawnEntity(PLUG)];
  const breaker = await chip("@inputs E:entity Go\nif (Go) { E:constraintBreak() }");
  world.linkPlug(socket.id, plug.id);
  world.connect(socket.id, "Entity", breaker.id, "E");
  plug.setInput("A", 2, world);
  assert.equal(out(socket, "A"), 2);
  breaker.setInput("Go", 1, world);
  step(3);
  assert.deepEqual([breaker.lastError ?? "", socket.linkedPlugId, plug.linkedSocketId, out(socket, "A"), world.plugLinks.size], ["", null, null, 0, 0]);
  assert.deepEqual(problems, []);
});

test("plugs and hard drives stay as they are when the mode changes", { skip: NO_WIREMOD }, async (t) => {
  const { world, wiremod, step, problems } = createLuaCircuit(t, { isLua: false });
  const [socket, plug, dhdd] = [await world.spawnEntity(SOCKET), await world.spawnEntity(PLUG), await world.spawnEntity(DHDD)];
  world.linkPlug(socket.id, plug.id);
  plug.setInput("A", 2, world);
  dhdd.writeCell(7, 70);
  step(3);
  const look = () => [out(socket, "A"), socket.linkedPlugId, plug.linkedSocketId, dhdd.readCell(7), out(dhdd, "Size"), dhdd.allowWrite];
  const before = look();
  for (const isLua of [true, false, true, false]) {
    await world.setWiremod(isLua ? wiremod : null);
    step(20);
    assert.deepEqual([look(), getWelds(world), Boolean(plug.original)], [before, isLua ? 1 : 0, isLua]);
    plug.setInput("A", 3, world);
    assert.equal(out(socket, "A"), 3);
    plug.setInput("A", 2, world);
  }
  assert.deepEqual(problems, []);
});
