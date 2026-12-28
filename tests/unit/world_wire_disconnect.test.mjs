import test from "node:test";
import assert from "node:assert/strict";
import { BaseEntity } from "../../js/entities/base_entity.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";

function createWorldWithPorts() {
  const world = new CircuitWorld(new Map());
  const source = new BaseEntity({ id: "source" });
  const sink = new BaseEntity({ id: "sink" });
  source.defineOutput("Text", "s", "connected");
  sink.defineInput("Text", "s");
  world.entities.set(source.id, source);
  world.entities.set(sink.id, sink);
  return { world, source, sink };
}

test("disconnecting the last wire resets its input to the type default", () => {
  const { world, source, sink } = createWorldWithPorts();
  const wire = world.connect(source.id, "Text", sink.id, "Text");

  assert.equal(sink.inputs.get("Text").value, "connected");

  world.disconnect(wire.id);

  assert.equal(sink.inputs.get("Text").value, "");
  assert.equal(source.outputs.get("Text").value, "connected");
});

test("disconnecting a source entity resets its connected inputs", () => {
  const { world, source, sink } = createWorldWithPorts();
  world.connect(source.id, "Text", sink.id, "Text");

  world.removeEntity(source.id);

  assert.equal(sink.inputs.get("Text").value, "");
});

test("an input has one wire, a new one takes the place of the old one", () => {
  const { world, sink } = createWorldWithPorts();
  const firstSource = new BaseEntity({ id: "first" });
  const secondSource = new BaseEntity({ id: "second" });
  firstSource.defineOutput("Text", "s", "first");
  secondSource.defineOutput("Text", "s", "second");
  world.entities.set(firstSource.id, firstSource);
  world.entities.set(secondSource.id, secondSource);

  const events = [];
  world.subscribe(({ type, wireId, wire }) => events.push([type, wireId ?? wire.id]));

  const firstWire = world.connect(firstSource.id, "Text", sink.id, "Text");
  const secondWire = world.connect(secondSource.id, "Text", sink.id, "Text");
  assert.equal(sink.inputs.get("Text").value, "second");
  assert.deepEqual([...world.wires.values()], [secondWire]);
  assert.equal(world.getInputSource(sink.id, "Text"), secondSource);
  assert.deepEqual(events, [["wire:added", firstWire.id], ["wire:removed", firstWire.id], ["wire:added", secondWire.id]]);

  firstSource.setOutput("Text", "more");
  assert.equal(sink.inputs.get("Text").value, "second");

  // An output can have many
  const other = new BaseEntity({ id: "other" });
  other.defineInput("Text", "s");
  world.entities.set(other.id, other);
  world.connect(secondSource.id, "Text", other.id, "Text");
  assert.equal(world.wires.size, 2);

  world.disconnect(secondWire.id);
  assert.equal(sink.inputs.get("Text").value, "");
  assert.equal(other.inputs.get("Text").value, "second");
});
