import { add, sub, toTriple } from "../libs/transform.js";
import { ENTITY_OUTPUT_NAME, WIRELINK_OUTPUT_NAME } from "../wire/wirelib.js";
import { WireEntity } from "../wire/wire_entity.js";
import { SOLID_TYPES } from "../world/entities.js";
import { placeEntity } from "../world/entity_methods.js";

/** Base of the components: entities that have a node in a circuit. */
export class BaseEntity extends WireEntity {
  #firstSpecialOutputs;

  static className = "base_entity";
  static title = "Base Entity";
  /** ENT.PrintName of the original: what E2 gets from getName() of an entity without a name. */
  static printName = "";
  static category = "Wiremod";
  static schema = [];
  static capabilities = {
    codeEditor: false
  };
  /** What runs its code, the name of an option of the circuit: a new one is only started, see compile(), if the circuit has it. "": it has no code. */
  static runtime = "";
  /** The card is bigger than others, and its minimal view is only the picture, without a header. */
  static isScreen = false;
  /** The card is as wide as that of a screen. It has a picture only while the player has the HUD, see hasBarePicture. */
  static isHud = false;
  /** Where the entity stands, seen from the left top corner of its card, in pixels of the canvas. */
  static cardAnchor = Object.freeze({ x: 0, y: 0 });
  /** The same if the user wants to have it at the right side, null: it cannot stand there. See beamSide in circuit_node.js. */
  static rightCardAnchor = null;
  /** The edge of its card with the connector for another card, "left" or "right". Null: it has none. */
  static connectorSide = null;
  /** True: the user has to add this connector, see linkConnector in circuit_node.js. */
  static hasOptionalConnector = false;
  /** It moves together with its card, not only when the card is dropped, see CircuitWorld.updateNode(). */
  static movesWhileDragged = false;
  /** Whether an entity has an "Entity" output from the start. In the game the player has to add it. */
  static defaultEntityOutput = false;
  /** False: a contraption is not an entity of the game, so E2 does not see it. */
  static isInWorld = true;
  /** True: a circuit can have only one of them. */
  static isSingle = false;
  /** True: it changes its color by itself, and that says something: a lamp, a beam. Then its card does not have this color. */
  static hasOwnColor = false;

  /**
   * @param {object} options
   * @param {string} options.id of its node, blueprints and wires know the entity by it
   * @param {number|null} [options.entIndex] its number in the 3D world
   * @param {string|null} [options.wireName] the name that E2 sees, given by the user (the Namer tool of the game)
   *   or by E2 with setName(). Null: it has none. The name of a node on the canvas is something else
   * @param {number[]} [options.worldOrigin] where it stands, see moveTo()
   * @param {object} [options.config] settings of its class. config.wirelinkOutput and config.entityOutput: it has
   *   these outputs from the start
   */
  constructor({ id, entIndex = null, wireName = null, worldOrigin, config = {} }) {
    const { className, defaultEntityOutput, printName } = new.target;
    super({
      entIndex, className, printName, ownerId: config?.ownerId, pos: worldOrigin,
      wireName: typeof wireName === "string" ? wireName : null
    });
    this.id = id;
    this.config = config;
    this.#firstSpecialOutputs = {
      [ENTITY_OUTPUT_NAME]: config?.entityOutput ?? defaultEntityOutput,
      [WIRELINK_OUTPUT_NAME]: config?.wirelinkOutput
    };
    this.worldOrigin = toTriple(worldOrigin);
    // By default it only marks a place: nothing hits or moves it
    this.solid = SOLID_TYPES.SOLID_NONE;
    this.frozen = true;
    this.gravity = false;
  }

  /** What E2 gets from getName(). */
  getName() {
    return this.wireName ?? this.printName;
  }

  /** How the world tip of the game calls it: by its name, or by its kind and its number. */
  getTipName() {
    if (this.wireName) return this.wireName;
    const kind = this.printName || this.className;
    return this.entIndex === null ? kind : `${kind} [${this.entIndex}]`;
  }

  /** ENT.WireDebugName: what it is, in a few words. */
  getDebugName() {
    return this.constructor.title;
  }

  /** Puts the entity to another place of the 3D world. */
  moveTo(place) {
    const delta = sub(place, this.worldOrigin);
    if (delta.some(Boolean)) this.shift(delta);
  }

  /** How far E2 has moved it stays the same. */
  shift(delta) {
    this.worldOrigin = add(this.worldOrigin, delta);
    const pos = add(this.pos, delta), world = this._world?.e2?.registry.world;
    if (world) placeEntity(world, this, { pos });
    else this.pos = pos;
  }

  /** Whether its minimal view is only its picture now, on the card, in windows and in the scene. */
  get hasBarePicture() {
    return this.constructor.isScreen;
  }

  getInspectorActions() {
    return [];
  }

  getCardHeaderActions() {
    return this.constructor.capabilities?.codeEditor
      ? [{ id: "code", label: "Code", actionId: "openCodeModal" }]
      : [];
  }

  async performAction(_actionId, _payload, _ctx) {
    return null;
  }

  renderCardPreview() {
    return null;
  }

  /** The circuit has got the entity, from now on E2 can see it. */
  initialize(world) {
    this._world = world;
    for (const [name, isWanted] of Object.entries(this.#firstSpecialOutputs)) {
      if (isWanted) this.setSpecialOutput(name, true);
    }
    if (this.constructor.isInWorld) world?.entityWorld?.add(this);
  }

  think(_dt, _world) {}

  /** The user has changed something while no time goes by, which counts as a tick of its own for quotas. */
  onChangeInPause() {}

  /** The circuit has given the entity away. */
  destroy(world) {
    world?.entityWorld?.remove(this);
    this.valid = false;
  }

  // ---------------------------------------------------------------------------
  // Duplicator (blueprint) support, modelled on Wiremod's duplicator:
  //   getDupeSpawnData()          ~ duplicator.RegisterEntityClass(...) argument list
  //   static dupeSpawnOptions()   ~ MakeWireEnt(...) / ENT:Setup(...) from those arguments
  //   buildDupeInfo()             ~ ENT:BuildDupeInfo()  (stored as record.dupeInfo)
  //   applyDupeInfo()             ~ ENT:ApplyDupeInfo(ply, ent, info, GetEntByID)
  //   finishDupePaste()           ~ work that needs the whole circuit pasted and wired
  //   onDupeFinished()            ~ AdvDupe_FinishPasting hook (after the whole paste)
  // Each entity class overrides only what it needs; blueprint.js stays generic.
  // ---------------------------------------------------------------------------

  /**
   * Data needed to recreate this entity, merged into its blueprint record
   * (next to id/className/node). Must be JSON-serializable.
   * @param {object} [_options] export options (e.g. saveE2Vars)
   */
  getDupeSpawnData(_options = {}) {
    const { entityOutput: _entity, wirelinkOutput: _wirelink, ...config } = this.config ?? {};
    const hasEntityOutput = this.hasSpecialOutput(ENTITY_OUTPUT_NAME);
    if (hasEntityOutput !== this.constructor.defaultEntityOutput) config.entityOutput = hasEntityOutput;
    if (this.hasSpecialOutput(WIRELINK_OUTPUT_NAME)) config.wirelinkOutput = true;
    const { wireName } = this;
    return { ...(wireName === null ? {} : { wireName }), config };
  }

  /** Options for world.spawnEntity() built from a blueprint record. */
  static dupeSpawnOptions(record) {
    return { wireName: record?.wireName ?? null, config: { ...(record?.config ?? {}) } };
  }

  /**
   * State that is restored after every entity of the blueprint is spawned
   * (memory contents, links to other entities, ...). Return null for none.
   * @param {object} [_options] export options (e.g. saveE2Vars)
   */
  buildDupeInfo(_options = {}) {
    return null;
  }

  /**
   * Restores buildDupeInfo() data. Runs after all entities of the blueprint are
   * spawned and before wires are connected.
   * @param {object|null} _info  record.dupeInfo
   * @param {{ world, record, getEntByID: (id) => BaseEntity|null }} _ctx
   *   getEntByID resolves ids saved in the blueprint to entities created by
   *   the same paste (like GetEntByID in Wiremod), or null.
   */
  applyDupeInfo(_info, _ctx) {}

  /**
   * Runs once the whole blueprint is spawned, linked and wired, one entity at a
   * time in blueprint order (wires are propagated after each call).
   * @param {{ world, record }} _ctx
   * @returns {Promise<{ rebuildNode?: boolean, error?: string }|null>}
   *   rebuildNode: ports may have changed, the view must rebuild the node.
   */
  async finishDupePaste(_ctx) {
    return null;
  }

  /**
   * Runs once every entity of the blueprint went through finishDupePaste()
   * (Wiremod: AdvDupe_FinishPasting), in blueprint order.
   * @param {{ world, record, entities: BaseEntity[] }} _ctx entities: all of this paste
   * @returns {{ error?: string }|null}
   */
  onDupeFinished(_ctx) {
    return null;
  }
}
