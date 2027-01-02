import { BaseEntity } from "./base_entity.js";
import { withOriginalClass } from "./original_class.js";
import { CELLS_PER_BLOCK, CellMemory, MemoryArea } from "../libs/cell_memory.js";
import { MemoryMapView } from "../libs/memory_map_view.js";

const MAX_CELL_ADDRESS = 262144;
const MAX_DUPE_ENTRIES = 512 * 512;
// The picture on the card: 4 rows of boxes that can be told apart
const CARD_MAP = { columns: 32, perBox: 4 };
const CARD_MAP_SCALE = 4; // pixels of the canvas in one of the card, for a graph that is zoomed in
const CARD_MAP_HINT = `A box is ${CARD_MAP.perBox * CELLS_PER_BLOCK} cells. Click to see them`;

function computeArraySize(value) {
  if (!value || typeof value !== "object") return 0;

  let maxIdx = -1;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      if (value[i] !== undefined) maxIdx = Math.max(maxIdx, i);
    }
    return maxIdx >= 0 ? maxIdx + 1 : 0;
  }

  for (const key of Object.keys(value)) {
    const idx = Number(key);
    if (Number.isInteger(idx) && idx >= 0 && value[key] !== undefined) {
      maxIdx = Math.max(maxIdx, idx);
    }
  }
  return maxIdx >= 0 ? maxIdx + 1 : 0;
}

/**
 * Dupeable hard drive (lua/entities/gmod_wire_dhdd.lua). While the original code of Wiremod runs, its class reads and writes the memory of this one, which the
 * windows show, see js/wiremod/lua_part.js.
 */
export class WireDhddEntity extends withOriginalClass(BaseEntity) {
  static className = "gmod_wire_dhdd";
  static title = "DHDD";
  static printName = "Wire Dupeable Hard Drive";
  static category = "Memory";

  constructor(opts = {}) {
    super(opts);

    this.memory = new CellMemory(MAX_CELL_ADDRESS);
    this.size = 0;
    this.rom = false;
    this.allowWrite = true;
    this.wantsUpdate = false;

    this.defineInput("Data", "r");
    this.defineInput("Clear", "n");
    this.defineInput("AllowWrite", "n", this.allowWrite ? 1 : 0);

    // All cells, a list that is only made if somebody looks. Chips that read and write single cells need the wirelink of the entity
    const { memory } = this;
    this.outputs.set("Memory", { type: "r", get value() { return memory.toArray(); }, set value(_list) {} });
    this.defineOutput("Size", "n", 0);
  }

  initialize(world) {
    super.initialize(world);
    this._showOutputs();
  }

  onOriginal(part) {
    if (part) part.call("share_cells");
    this.#updateLua();
    this.wantsUpdate = !part;
  }

  /** The class in Lua has to know of changes that it has not made. */
  #updateLua() {
    this.original?.call("update_cells", this.size, this.allowWrite, this.rom);
  }

  /** ENT.Memory of Lua is another table now: that of the input Data, or an empty one. */
  onMemoryReplaced(input, size) {
    this.#loadCells(input === "Data" ? this.inputs.get("Data").value : null);
    this.size = size;
  }

  /** Lua gives the output Memory an empty list, as all cells are here. */
  setOutput(name, value) {
    if (this.original && name === "Memory") {
      if (this._world?.isOutputWired(this.id, name)) super.setOutput(name, this.memory.toArray());
    } else super.setOutput(name, value);
  }

  readCell(address) {
    if (this.original) return this.original.readCell(address);
    return this.readMemory(address);
  }

  /** What a cell has, also for the class in Lua. */
  readMemory(address) {
    const cell = Math.floor(Number(address));
    if (!Number.isFinite(cell) || cell < 0 || cell >= MAX_CELL_ADDRESS) return 0;
    const data = this.memory.get(cell) ?? 0;
    return typeof data === "number" && Number.isFinite(data) ? data : 0;
  }

  writeCell(address, value) {
    if (this.original) return this.original.writeCell(address, Number(value ?? 0));
    const cell = Math.floor(Number(address));
    const num = Number(value ?? 0);
    if (!Number.isFinite(cell) || !Number.isFinite(num) || cell < 0 || cell >= MAX_CELL_ADDRESS) {
      return false;
    }

    if (this.allowWrite) this.storeCell(cell, num);
    this.wantsUpdate = true;
    return true;
  }

  /** Writes a cell without asking AllowWrite: that is for chips, not for the user. */
  setCell(cell, value) {
    this.storeCell(cell, value);
    this.#updateLua();
  }

  /** The same for the class itself, here and in Lua. */
  storeCell(cell, value) {
    if (value !== 0) this.memory.set(cell, value);
    else this.memory.delete(cell);
    this.size = Math.max(this.size, cell + 1);
    this.wantsUpdate = true;
  }

  /** Other data instead of all cells, for the user. @param {Map<number, number>} cells without zeros */
  replaceMemory(cells) {
    this.memory.clear();
    this.size = 0;
    for (const [cell, value] of cells) this.storeCell(cell, value);
    this.wantsUpdate = true;
    this.#updateLua();
  }

  _showOutputs() {
    if (this._world?.isOutputWired(this.id, "Memory")) this.setOutput("Memory", this.memory.toArray());
    this.setOutput("Size", this.size);
    this.overlayText = this.rom
      ? `ROM\nSize: ${this.size} bytes`
      : `DHDD\nSize: ${this.size} bytes`;
  }

  /** Map of the memory: the blocks in use. A click opens the cells of a block. */
  renderCardPreview() {
    this._paintMap();
    return {
      previewKey: "memory-map",
      tag: "canvas",
      className: "memory-map-card",
      attrs: { role: "img", "aria-label": "Map of the memory in use", "data-hint": CARD_MAP_HINT },
      mount: (el, { view }) => {
        const onPick = (block) =>
          view?.onEntityAction?.(this, { actionId: "openMemory", payload: block * CELLS_PER_BLOCK });
        this._map = { view: new MemoryMapView(el, { onPick }), revision: -1 };
        this._paintMap();
      }
    };
  }

  _paintMap() {
    const { _map: map, memory } = this;
    if (!map || map.revision === memory.revision) return;
    map.revision = memory.revision;
    map.view.draw({ area: new MemoryArea([memory]), ...CARD_MAP }, CARD_MAP_SCALE);
  }

  getCardHeaderActions() {
    return [{ id: "openMemory", label: "HEX", actionId: "openMemory" }];
  }

  getInspectorActions() {
    return [{ id: "openMemory", label: "Open Memory", primary: true }];
  }

  async performAction(actionId, payload, ctx = {}) {
    if (actionId !== "openMemory") return;
    await ctx.openMemoryModal?.(this, Number(payload) || 0);
    ctx.view?.refreshReadouts?.();
  }

  onInputChange(name, value) {
    if (this.original) {
      if (name === "AllowWrite") this.allowWrite = Number(value) >= 1; // blueprints keep it
      this.original.triggerInput(name);
      return;
    }
    if (name === "Data") {
      if (!value || typeof value !== "object") return;
      if (!this.allowWrite) return;

      this.#loadCells(value);
      this.size = computeArraySize(value);
      this.wantsUpdate = true;
    } else if (name === "Clear") {
      if (Number(value) !== 0) {
        this.memory.clear();
        this.size = 0;
        this.wantsUpdate = true;
      }
    } else if (name === "AllowWrite") {
      this.allowWrite = Number(value) >= 1;
    }
  }

  /** Other data instead of all cells. @param {any[]|Record<string, any>|null} values null: none */
  #loadCells(values) {
    this.memory.clear();
    for (const [key, raw] of Object.entries(values ?? {})) {
      const address = Number(key), value = Number(raw);
      if (Number.isInteger(address) && address >= 0 && address < MAX_CELL_ADDRESS && Number.isFinite(value) && value !== 0) this.memory.set(address, value);
    }
  }

  think(_dt, _world) {
    if (!this.wantsUpdate || this.original) return;
    this.wantsUpdate = false;
    this._showOutputs();
  }

  // Wiremod ENT:BuildDupeInfo(): ROM flag, AllowWrite and the memory contents
  // (up to 512^2 cells) are saved with the blueprint.
  buildDupeInfo() {
    const savedMemory = {};
    let count = 0;
    for (const [addr, val] of this.memory.entries()) {
      count += 1;
      if (count > MAX_DUPE_ENTRIES) break;
      savedMemory[addr] = val;
    }
    return {
      ROM: this.rom,
      DHDD: {
        Memory: savedMemory,
        AllowWrite: this.allowWrite
      }
    };
  }

  applyDupeInfo(info) {
    if (info && typeof info === "object") this._loadDupeInfo(info);
  }

  _loadDupeInfo(info = {}) {
    if (info?.DHDD && typeof info.DHDD === "object") {
      const rawMem = info.DHDD.Memory || {};
      this.#loadCells(rawMem);
      this.size = computeArraySize(rawMem);
      if (info.DHDD.AllowWrite !== undefined) {
        this.allowWrite = Boolean(info.DHDD.AllowWrite);
      }
      if (!this.original) this._showOutputs();
    }
    this.rom = Boolean(info?.ROM ?? false);
    this.#updateLua();
  }

  destroy(world) {
    this._map = null;
    super.destroy(world);
  }
}