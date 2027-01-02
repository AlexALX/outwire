// js/circuit/circuit_access.js
// The wires of the circuit for the libraries of E2. Outputs have the names of the game here, see wirelib.js.
import { normalizeIncludeKey } from "../expression2/base/preprocessor.js";
import { getPortType, SPECIAL_OUTPUTS, toGameName, toPortName } from "../wire/wirelib.js";

export class CircuitAccess {
  /** @param {import("./circuit_world.js").CircuitWorld} world */
  constructor(world) {
    this.world = world;
  }

  /** Is this an entity of the circuit? Others, as players and the world itself, have no wires. */
  has(ent) {
    return ent != null && this.world.entities.get(ent.id) === ent;
  }

  /** Is this a component of the circuit, which only the circuit can make? */
  hasClass(className) {
    return this.world.entityClasses.has(className);
  }

  /** What an input is wired to: { ent, port }, or null. */
  getSource(ent, input) {
    const wire = this.has(ent) && this.world.getInputWire(ent.id, input);
    if (!wire) return null;
    const source = this.world.entities.get(wire.fromId);
    return { ent: source, port: toGameName(source, wire.fromPort) };
  }

  /** The inputs that are wired to an output: [{ ent, port }] */
  getTargets(ent, output) {
    if (!this.has(ent)) return [];
    const fromPort = toPortName(ent, output);
    return [...this.world.wires.values()]
      .filter((wire) => wire.fromId === ent.id && wire.fromPort === fromPort)
      .map((wire) => ({ ent: this.world.entities.get(wire.toId), port: wire.toPort }));
  }

  /** WireLib.Link_End(): the input gets the value at once, also when it is the same. False: other type. */
  createWire(ent, input, source, output) {
    if (!this.has(ent) || !this.has(source)) return false;
    if (getPortType(ent, "inputs", input) !== getPortType(source, "outputs", output)) return false;
    this.world.connect(source.id, toPortName(source, output), ent.id, input);
    return true;
  }

  /** WireLib.Link_Clear() */
  deleteWire(ent, input) {
    const wire = this.has(ent) && this.world.getInputWire(ent.id, input);
    if (wire) this.world.disconnect(wire.id);
  }

  createWirelink(ent) {
    this.createSpecialOutput(ent, "wirelink");
  }

  /** WireLib.CreateWirelinkOutput() and WireLib.CreateEntityOutput() @param {"wirelink"|"entity"} gameName */
  createSpecialOutput(ent, gameName) {
    const { name } = SPECIAL_OUTPUTS.find((output) => output.gameName === gameName);
    if (!this.has(ent) || ent.hasSpecialOutput(name)) return;
    ent.setSpecialOutput(name, true);
    this.world.emit({ type: "entity:ports-changed", entityId: ent.id, entity: ent });
  }

  /**
   * ENT:Setup(): gives a chip new code.
   * @param {object|null} includeFiles code of its include files by path, null: they are loaded
   */
  async upload(ent, code, includeFiles = null) {
    if (this.has(ent)) await ent.upload?.(this.world, code, includeFiles);
  }

  /** The same with a script that the player has, or nothing if there is no such file. */
  async uploadFile(ent, path) {
    let code;
    try {
      code = await this.world.e2.loadInclude(path, "", normalizeIncludeKey(path));
    } catch {
      return;
    }
    await this.upload(ent, code);
  }

  /** Takes an entity out of the circuit; false: it is not in it. */
  remove(ent) {
    if (!this.has(ent)) return false;
    this.world.removeEntity(ent.id);
    return true;
  }
}
