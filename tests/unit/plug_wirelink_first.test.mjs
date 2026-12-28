import test from "node:test";
import assert from "node:assert/strict";
import { importBlueprint } from "../../js/circuit/blueprint.js";
import { createTestCircuit } from "./test_circuit.mjs";

function plugEntity(id) {
  return {
    id,
    className: "gmod_wire_plug",
    config: { arrayInput: false, socketKey: "default", wirelinkOutput: true }
  };
}

function chipEntity(id, code) {
  return { id, className: "gmod_wire_expression2", config: {}, code };
}

async function importInto(world, blueprint) {
  const { errors, idMap } = await importBlueprint(world, blueprint);
  const get = (id) => world.entities.get(idMap.get(id));
  return { errors, get };
}

function wire(fromId, fromPort, toId, toPort) {
  return { fromId, fromPort, toId, toPort };
}

// Pasted chips run with duped() = 1 instead of first(), like in GMod.
const BOARD_CODE = (value) =>
  `@name Chip\n@inputs Board:wirelink\n\nif (first() | duped()) {\nBoard["A", number] = ${value}\n}`;

test("imported chip sees wired wirelink during its duped() pass", async () => {
  const { world } = createTestCircuit();
  const { errors, get } = await importInto(
    world,
    {
      entities: [chipEntity("chip", BOARD_CODE(123)), plugEntity("plug")],
      wires: [wire("plug", "Wirelink", "chip", "Board")]
    }
  );

  assert.deepEqual(errors, []);
  assert.equal(get("plug").inputs.get("A").value, 123);
});

test("every imported chip sees its wirelink during duped(), regardless of entity order", async () => {
  const { world } = createTestCircuit();
  const { errors, get } = await importInto(
    world,
    {
      entities: [
        chipEntity("cpu", BOARD_CODE(111)),
        plugEntity("plug-cpu"),
        plugEntity("plug-gpu"),
        chipEntity("gpu", BOARD_CODE(222)),
        chipEntity("snd", BOARD_CODE(333)),
        plugEntity("plug-snd")
      ],
      wires: [
        wire("plug-cpu", "Wirelink", "cpu", "Board"),
        wire("plug-gpu", "Wirelink", "gpu", "Board"),
        wire("plug-snd", "Wirelink", "snd", "Board")
      ]
    }
  );

  assert.deepEqual(errors, []);
  assert.equal(get("plug-cpu").inputs.get("A").value, 111);
  assert.equal(get("plug-gpu").inputs.get("A").value, 222);
  assert.equal(get("plug-snd").inputs.get("A").value, 333);
});

test("chip duped() pass sees outputs of a chip compiled before it through socket/plug", async () => {
  const { world } = createTestCircuit();
  const biosCode = `@name BIOS\n@outputs BIOS_ID\n\nif (first() | duped()) {\nBIOS_ID = 42\n}`;
  const cpuCode =
    `@name CPU\n@inputs Board:wirelink InA\n\nif (first() | duped()) {\nBoard["A", number] = InA + 1\n}`;

  const { errors, get } = await importInto(
    world,
    {
      entities: [
        chipEntity("bios", biosCode),
        chipEntity("cpu", cpuCode),
        {
          id: "socket",
          className: "gmod_wire_socket",
          config: { arrayInput: false, attachRange: 72, socketKey: "default" },
          dupeInfo: { Socket: { Plug: "plug" } }
        },
        plugEntity("plug")
      ],
      wires: [
        wire("bios", "BIOS_ID", "socket", "A"),
        wire("plug", "A", "cpu", "InA"),
        wire("plug", "Wirelink", "cpu", "Board")
      ]
    }
  );

  assert.deepEqual(errors, []);
  assert.equal(get("plug").inputs.get("A").value, 43);
});

test("wire connected after first() does not re-run first(); recompile sees it", async () => {
  const { world } = createTestCircuit();
  const plug = await world.spawnEntity("gmod_wire_plug", plugEntity("plug"));
  const chip = await world.spawnEntity("gmod_wire_expression2", {
    id: "chip",
    config: { code: BOARD_CODE(123) }
  });

  world.connect("plug", "Wirelink", "chip", "Board");
  world.propagateWires();
  assert.equal(plug.inputs.get("A").value, 0, "first() must not run again on wire connect");

  await chip.compile(world);
  assert.equal(plug.inputs.get("A").value, 123, "recompiled chip sees the wirelink in first()");
});

test("reset() keeps wired input values for the new first()", async () => {
  const { world, step } = createTestCircuit();
  const code =
    `@name Chip\n@inputs Board:wirelink Rst\n\n` +
    `if (first() | duped()) {\nBoard["A", number] = 123\n}\n` +
    `if (~Rst & Rst) {\nreset()\n}`;
  const { get } = await importInto(
    world,
    {
      entities: [chipEntity("chip", code), plugEntity("plug")],
      wires: [wire("plug", "Wirelink", "chip", "Board")]
    }
  );

  const plug = get("plug");
  const chip = get("chip");
  assert.equal(plug.inputs.get("A").value, 123);

  plug.setInput("A", 0, world);
  chip.setInput("Rst", 1, world);
  step();
  assert.equal(plug.inputs.get("A").value, 123, "first() after reset() sees Board");
});
