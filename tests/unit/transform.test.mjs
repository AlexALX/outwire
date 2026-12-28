import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { makeVec } from "../../js/world/vector.js";
import {
  angleMatrix,
  localToWorld,
  matrixAngles,
  spinMatrix,
  toTriple,
  worldToLocal
} from "../../js/libs/transform.js";
import { shapeNormal, traceLine, traceShape } from "../../js/libs/trace.js";

const near = (actual, expected, eps = 1e-6) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < eps, `${actual} != ${expected}`));
};

test("local axes follow the angles of an entity", () => {
  near(localToWorld([10, 0, 0], angleMatrix([0, 90, 0]), [1, 2, 3]), [8, 1, 3]);
  // Pitch looks down when it is positive, roll 180 turns up into down
  near(angleMatrix([90, 0, 0])[0], [0, 0, -1]);
  near(angleMatrix([0, 180, 180])[2], [0, 0, -1]);
  const m = angleMatrix([20, -130, 75]);
  near(worldToLocal([1, 2, 3], m, localToWorld([1, 2, 3], m, [4, 5, 6])), [4, 5, 6]);
});

test("matrixAngles gives the angles back", () => {
  for (const angles of [[0, 0, 0], [20, -130, 75], [-60, 10, 179], [0, 180, 180]]) {
    near(angleMatrix(matrixAngles(angleMatrix(angles))).flat(), angleMatrix(angles).flat());
  }
  const straightDown = angleMatrix([90, 40, 0]);
  near(angleMatrix(matrixAngles(straightDown)).flat(), straightDown.flat());
});

test("spinMatrix turns an entity around its own up axis", () => {
  near(matrixAngles(spinMatrix(angleMatrix([0, 10, 0]), 25)), [0, 35, 0]);
  const tilted = angleMatrix([0, 0, 30]);
  near(spinMatrix(tilted, 77)[2], tilted[2]);
});

test("a trace stops at the surface of a box and starts at 0 inside of it", () => {
  const box = { type: "box", min: [-1, -1, 0], max: [1, 1, 2] };
  assert.equal(traceShape(box, [0, 0, -2], [0, 0, 4]), 0.5);
  assert.equal(traceShape(box, [0, 0, 1], [0, 0, 4]), 0);
  assert.equal(traceShape(box, [0, 0, 2], [0, 0, 4]), null);
  assert.equal(traceShape(box, [3, 0, -2], [0, 0, 4]), null);
});

test("a trace goes through the hole of a ring", () => {
  const ring = { type: "ring", radius: 10, hole: 2, z0: 1, z1: 3 };
  assert.equal(traceShape(ring, [5, 0, 0], [0, 0, 10]), 0.1);
  assert.equal(traceShape(ring, [5, 0, 10], [0, 0, -10]), 0.7);
  assert.equal(traceShape(ring, [1, 0, 0], [0, 0, 10]), null);
  assert.equal(traceShape(ring, [11, 0, 0], [0, 0, 10]), null);
  assert.equal(traceShape(ring, [20, 0, 2], [-20, 0, 0]), 0.5);
  assert.equal(traceShape(ring, [0, 0, 2], [20, 0, 0]), 0.1);
  assert.equal(traceShape({ ...ring, hole: 0 }, [0, 0, 0], [0, 0, 10]), 0.1);
});

test("shapeNormal looks out of the side that was hit", () => {
  const box = { type: "box", min: [-1, -1, 0], max: [1, 1, 2] };
  near(shapeNormal(box, [0.2, 0.1, 0]), [0, 0, -1]);
  near(shapeNormal(box, [1, 0.1, 1]), [1, 0, 0]);
  const ring = { type: "ring", radius: 10, hole: 2, z0: 1, z1: 3 };
  near(shapeNormal(ring, [6, 8, 2]), [0.6, 0.8, 0]);
  near(shapeNormal(ring, [0, 2, 2]), [0, -1, 0]); // the wall of the hole looks at its middle
  near(shapeNormal(ring, [5, 0, 3]), [0, 0, 1]);
});

test("a normal turns with the entity, a hull stops earlier than a line", () => {
  const { entities: world } = createCoreRegistry().world;
  const ent = world.createEntity({ pos: [10, 0, 0], angles: [0, 180, 0] });
  ent.collider = { type: "box", min: [-2, -1, -1], max: [1, 1, 1] };
  const run = (y, hull) => traceLine([ent], [0, y, 0], [20, y, 0], [], { hull });
  near(run(0).pos, [9, 0, 0]);
  near(run(0).normal, [-1, 0, 0]);
  assert.equal(run(1.5).entity, null);
  const hull = { min: [-0.5, -1, -1], max: [3, 1, 1] };
  near(run(1.5, hull).pos, [6, 1.5, 0]); // the front of the hull is 3 units ahead
});

test("traceLine finds the closest entity and honours the filter", () => {
  const { entities: world } = createCoreRegistry().world;
  const make = (z) => {
    const ent = world.createEntity({ pos: [0, 0, z] });
    ent.collider = { type: "box", min: [-1, -1, -1], max: [1, 1, 1] };
    return ent;
  };
  const far = make(20);
  const close = make(10);
  world.createEntity({ pos: [0, 0, 5] }); // no collider
  const run = (filter) => traceLine(world.entities.values(), [0, 0, 0], [0, 0, 40], filter);

  assert.equal(run().entity, close);
  near(run().pos, [0, 0, 9]);
  assert.equal(run([close]).entity, far);
  assert.equal(run([close, far]).entity, null);
});

test("E2 moves, turns and freezes props like Wiremod's propcore", async () => {
  const registry = createCoreRegistry();
  const ent = registry.world.entities.createEntity({ pos: [100, 0, 0], angles: [0, 90, 0] });
  const ray = registry.world.entities.createEntity({});
  ray.angVel = [0, 50, 0];
  const chip = await createChip(
    `@inputs Base:entity Ray:entity Offset:vector
@outputs World:vector Local:vector
#ifdef entity:propFreeze(number)
Ray:setPos(Base:toWorld(Offset + vec(0, 1, 0)))
Ray:setAng(Base:angles())
Ray:propFreeze(1)
#endif
World = Ray:pos()
Local = Base:toLocal(Ray:pos())`,
    registry,
    { inputs: { Base: ent, Ray: ray, Offset: makeVec(5, 1, 2) } }
  );
  near(ray.pos, [98, 5, 2]);
  assert.deepEqual(ray.angles, [0, 90, 0]);
  assert.equal(ray.frozen, true);
  assert.deepEqual(ray.angVel, [0, 0, 0]);
  near(toTriple(chip.vars.Local), [5, 2, 2]);
  chip.stop();
});

test("applyAngForce accepts the angles made by ang()", async () => {
  const registry = createCoreRegistry();
  const ent = registry.world.entities.createEntity({ mass: 10 });
  const run = () => createChip(
    "@inputs Wheel:entity\nWheel:applyAngForce(ang(0, -1000, 0))",
    registry,
    { inputs: { Wheel: ent } }
  );
  (await run()).stop();
  near(ent.angVel, [0, -5, 0]);
  ent.frozen = true;
  (await run()).stop();
  near(ent.angVel, [0, -5, 0]);
});
