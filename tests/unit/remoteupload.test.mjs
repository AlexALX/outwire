// Chips give other chips new code (remoteupload.lua) and remove themselves
import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { createTestCircuit, loadExample } from "./test_circuit.mjs";

const OLD = "@name Old\n@inputs A\n@outputs B\nB = A";

/** A chip that runs \`code\` for the chip Target when Go changes. */
const spawnUploader = async (circuit, target, code) => {
  const chip = await circuit.spawnChip(`@name Uploader
@inputs Go
@outputs Text:string
@strict
if (Go) {
    local Target = entity(${target.entIndex})
    ${code}
}`);
  return {
    chip,
    async run() {
      chip.setInput("Go", chip.inputs.get("Go").value + 1, circuit.world);
      await circuit.settle();
      return chip.chip.entity.errorMessage;
    }
  };
};

test("remoteSetCode replaces the code of a chip in the circuit", async () => {
  const circuit = createTestCircuit();
  const { world, step } = circuit;
  const target = await circuit.spawnChip(OLD);
  const source = await circuit.spawnChip("@name Source\n@outputs Out\nOut = 5");
  world.connect(source.id, "Out", target.id, "A");
  const events = [];
  world.subscribe((event) => events.push(event.type));
  const uploader = await spawnUploader(circuit, target, `Target:remoteSetCode("@name New
@inputs A
@outputs B Code:string
if (first()) { Code = getCode() }
B = A * 10")`);
  assert.equal(await uploader.run(), "");
  step();
  assert.equal(target.lastError, "");
  assert.equal(target.getName(), "New");
  assert.deepEqual([...target.outputs.keys()], ["B", "Code"]);
  assert.equal(target.outputs.get("B").value, 50);
  assert.match(target.chip.vars.Code, /^@name New\n[^]*B = A \* 10$/);
  assert.equal(target.config.code, target.chip.vars.Code);
  assert.ok(events.includes("entity:ports-changed"));

  // Only one upload in a second
  target.code = "";
  await uploader.run();
  assert.equal(target.code, "");
});

test("remoteSetCode with include files", async () => {
  const circuit = createTestCircuit({ "lib/other.txt": "function number other() { return 1 }" });
  const target = await circuit.spawnChip(OLD);
  const uploader = await spawnUploader(circuit, target, `local Files = table()
Files["lib/mine", string] = "function number mine() { return 42 }"
Target:remoteSetCode("@name New\\n@outputs B Files:string\\n#include \\"lib/mine\\"
B = mine() local All = getCodeIncludes() Files = All:keys():concat() + All[\\"lib/mine\\", string]:length()", Files)`);
  assert.equal(await uploader.run(), "");
  assert.equal(target.lastError, "");
  assert.equal(target.chip.vars.B, 42);
  assert.equal(target.chip.vars.Files, "lib/mine36");
});

test("a chip gets only the include files that came with its code", async () => {
  const files = { "lib/other.txt": "function number other() { return 7 }" };
  files["scripts/main.txt"] = "@name FromFile\n@outputs B\n#include \"lib/other\"\nB = other()";
  const circuit = createTestCircuit(files);
  const first = await circuit.spawnChip(OLD);
  const uploader = await spawnUploader(circuit, first, `Target:remoteSetCode("@name New\\n#include \\"lib/other\\"")`);
  await uploader.run();
  assert.match(first.lastError, /Problem including file 'lib\/other.txt'/);

  // A file that the player has is uploaded with everything that it needs
  const other = createTestCircuit(files);
  const second = await other.spawnChip(OLD);
  const byFile = await spawnUploader(other, second, `Target:remoteUpload("scripts/main.txt")`);
  await byFile.run();
  assert.equal(second.lastError, "");
  assert.deepEqual([second.getName(), second.chip.vars.B], ["FromFile", 7]);
});

test("remoteUpload of a file that does not exist changes nothing", async () => {
  const circuit = createTestCircuit();
  const target = await circuit.spawnChip(OLD);
  const uploader = await spawnUploader(circuit, target, `Target:remoteUpload("nothing.txt")`);
  assert.equal(await uploader.run(), "");
  assert.deepEqual([target.code, target.lastError], [OLD, ""]);
});

test("code with an error stops the chip if it comes from remoteSetCode, but not from a file", async () => {
  const files = { "broken.txt": "@name Broken\nfoo(" };
  const run = async (code) => {
    const circuit = createTestCircuit(files);
    const target = await circuit.spawnChip("@name Old\n@persist N\nevent tick() { N++ }");
    await (await spawnUploader(circuit, target, code)).run();
    assert.match(target.lastError, /Unexpected token|Parser Error/);
    const { N } = target.chip.vars;
    circuit.step();
    return { isRunning: target.chip.isRunning, error: target.error, ticks: target.chip.vars.N - N };
  };
  assert.deepEqual(await run('Target:remoteSetCode("@name Broken\\nfoo(")'), { isRunning: false, error: true, ticks: 0 });
  assert.deepEqual(await run('Target:remoteUpload("broken.txt")'), { isRunning: true, error: false, ticks: 1 });
});

test("a chip can replace its own code", async () => {
  const circuit = createTestCircuit();
  const chip = await circuit.spawnChip(`@name Loader\n@outputs Out\nentity():remoteSetCode("@name Loaded\\n@outputs Out\\nOut = 3")\nOut = 1`);
  assert.equal(chip.chip.vars.Out, 1);
  await circuit.settle();
  assert.deepEqual([chip.getName(), chip.chip.vars.Out], ["Loaded", 3]);
});

test("wrong targets and include files", async () => {
  const run = async (code) => {
    const circuit = createTestCircuit();
    const target = await circuit.spawnChip(OLD);
    return (await spawnUploader(circuit, target, code)).run();
  };
  assert.match(await run(`noentity():remoteSetCode("")`), /Invalid entity!/);
  assert.match(await run(`owner():remoteSetCode("")`), /Cannot remoteSetCode non-expression2 chips!/);
  assert.match(await run(`Target:remoteSetCode("", table("a" = 1))`), /Non-string value given to remoteSetCode/);
});

test("the Remote Executor of ALX PC runs programs", async () => {
  const { world, spawnChip, step } = createTestCircuit(loadExample);
  const bios = await spawnChip("@name BIOS");
  const executor = await spawnChip(await loadExample("alx_pc/remote/_generic_.txt"));
  const remote = await spawnChip(await loadExample("alx_pc/RemoteExecutor.txt"));
  remote.setInput("InA", bios.entIndex, world);
  world.connect(remote.id, "EntID", executor.id, "ExecutorID");
  world.connect(executor.id, "RemoteEntID", remote.id, "ExecutorID");

  const program = `@name Hello
@outputs Text:string
if (first()) {
    AppManifest = table("name" = "Hello program")
    #include "alx_pc/remote/e2_include"
}
event remote(Sender:entity, Player:entity, Payload:table) {
    Text = "Hello " + Payload["Assets", table]["to", string]
}`;
  const caller = await spawnChip(`@name Caller
@outputs Log:string
if (first()) {
    dsSetScope(2)
    local Info = table("ext" = "e2r", "content" = ${JSON.stringify(program)}, "includes" = table())
    Info["assets", table] = table("to" = "world")
    dsSendDirect("executeCode", entity(${remote.entIndex}), table("FInfo" = Info))
}
if (dsClk("initExecutor")) {
    Log = dsGetTable()[2, table]["name", string]
    dsSendDirect("executeInitDone", entity(${remote.entIndex}), 1)
}`);
  assert.equal(caller.lastError, "");
  for (let i = 0; i < 6; i += 1) {
    step();
    await wait(20);
  }
  assert.equal(executor.lastError, "");
  assert.equal(executor.getName(), "Hello");
  assert.equal(caller.chip.vars.Log, "Hello program");
  assert.equal(executor.chip.vars.Text, "Hello world");
});

test("selfDestruct and selfDestructAll take chips out of the circuit", async () => {
  const circuit = createTestCircuit();
  const { registry, world, spawnChip, settle } = circuit;
  const chip = await spawnChip(`@name Chip\n@inputs Go All\n@outputs Out\nif (Go) { selfDestruct(), Out = 1 } if (All) { selfDestructAll() }`);
  const target = await spawnChip("@name Target\n@inputs In");
  world.connect(chip.id, "Out", target.id, "In");
  chip.setInput("Go", 1, world);
  assert.equal(chip.chip.vars.Out, 1, "the execution goes on");
  await settle();
  assert.deepEqual([...world.entities.keys()], [target.id]);
  assert.equal(world.wires.size, 0);

  const [first, second, free] = [await spawnChip(chip.code), await spawnChip(OLD), await spawnChip(OLD)];
  registry.world.constraints.addConstraint("Weld", first, second);
  first.setInput("All", 1, world);
  await settle();
  assert.deepEqual([...world.entities.keys()], [target.id, free.id]);
});
