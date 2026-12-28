// js/ui/nodes/cd/cd_windows.js
// Connects the windows of CD drives and discs to the world: a new drive or disc is set
// up in its window first, and "Configure" opens the same window later.

import { getFreeName } from "../../common/dialog.js";
import { createDiscModal } from "./cd_disc_modal.js";
import { createDriveModal } from "./cd_drive_modal.js";
import { getArchiveName } from "../saved_lists.js";
import { packSaved } from "./disc_archive.js";
import { createDiscPicker } from "./disc_picker.js";
import { writeDisc } from "../device_tasks.js";
import { createDiscSaveModal, describeLosses } from "./disc_save_modal.js";
import { createDiscSectorModal } from "./disc_sector_modal.js";
import { packDrives } from "./drive_file.js";
import { SavedLibrary } from "./saved_library.js";

const DRIVE_HEIGHT = 1040; // of the card, to show a new drive whole
const DISC_CARD = { width: 384, height: 252, gap: 16 };
// Settings that make another disc of it, without the colour
const DISC_SHAPE = ["model", "precision", "iradius", "skin"];

/**
 * @param {{ world: object, view: object, onChange: () => void, history: import("../circuit_history.js").CircuitHistory, store: import("./saved_library.js").CdStore, saveFile: (file: object) => Promise,
 *   saveArchive: (file: { fileName: string, getBytes: () => Promise<Uint8Array> }) => Promise<boolean> }} page
 *   onChange: the user has changed a drive or a disc, store: for drives and discs of the user, saveFile: gets the result of createDiscSaveModal().open(),
 *   saveArchive: saves a .zip with discs or a .json with drives, false: cancelled
 */
export function createCdWindows({ world, view, onChange, history, store, saveFile, saveArchive }) {
  const library = new SavedLibrary(store);
  library.load();
  const saveModal = createDiscSaveModal();
  const saveDisc = async (disc) => {
    const result = await saveModal.open(disc);
    if (result) await saveFile(result);
  };
  /** What images of all saved discs or templates would not have, or "". */
  const describeImages = async (kind) => {
    if (kind === "templates") return "Templates are empty: images will be filled with zeros and do not keep their settings.";
    const names = [];
    for (const { name, settings } of [...library.get("discs")]) {
      if (describeLosses({ settings, memory: await library.loadDiscData(name) })) names.push(name);
    }
    return names.length ? `Images cannot have all of the data of: ${names.join(", ")}.` : "";
  };
  const saveAll = async (kind, onProgress) => {
    const title = `Download All ${kind === "discs" ? "Discs" : "Templates"} (${library.get(kind).length})`;
    const result = await saveModal.openArchive({ title, fileName: getArchiveName(kind, new Date()), imageNote: describeImages(kind) });
    if (!result) return false;
    const { fileName, format } = result;
    return saveArchive({ fileName, getBytes: () => packSaved(library, kind, { write: writeDisc, format, onProgress }) });
  };
  const saveDrives = () => saveArchive({
    fileName: getArchiveName("drives", new Date(), "json"),
    getBytes: async () => new TextEncoder().encode(packDrives(library.get("drives")))
  });
  const driveModal = createDriveModal({ library, saveDrives });
  // A disc that is still being set up has no node
  const sectorModal = createDiscSectorModal({ getDiscName: (disc) => world.getDisplayName(disc) || disc.name });
  const discModal = createDiscModal({ library, saveDisc, saveAll, openSector: sectorModal.open });
  const discPicker = createDiscPicker({ library });
  /** Names on the canvas and the ones that E2 sees, for a new name that is not one of them. */
  const getTakenNames = (except = null) =>
    Array.from(world.nodes.values())
      .filter((node) => node.entity !== except)
      .flatMap((node) => [node.displayName, node.entity?.wireName])
      .filter(Boolean);
  const refresh = () => {
    onChange();
    world.propagateWires();
    view.refreshReadouts();
  };

  /**
   * A disc goes out of its drive before the user changes it. Chips do not notice other data on a
   * disc that stays inside, and would go on with the old ones.
   */
  const takeOut = (disc) => world.entities.get(disc.hostNodeId)?.ejectDisc?.(world);

  /** A disc for the window of its sectors: what is saved there is a change by the user. */
  const getSectorSource = (disc) => ({
    id: disc.id,
    geometry: disc.geometry,
    get memory() {
      return disc.memory;
    },
    get memoryRevision() {
      return disc.memoryRevision;
    },
    writeSector(...args) {
      takeOut(disc);
      disc.writeSector(...args);
      onChange();
    }
  });

  /** The card of a drive is tall, so it starts higher than the centre of the canvas. */
  const placeDrive = ({ x, y }) => {
    const top = view.getViewportWorldRect().y + 20;
    return { x, y: Math.max(Math.min(top, y), y - DRIVE_HEIGHT / 2) };
  };

  /** A new disc goes next to a drive, not on top of it, so that it can be dragged in. */
  const placeDisc = ({ x, y }) => {
    const { width, height, gap } = DISC_CARD;
    for (const drive of world.entities.values()) {
      const card = drive.className === "cd_drive" && view.cardEls.get(drive.id);
      if (!card) continue;
      const { x: left, y: top } = world.nodes.get(drive.id).position;
      const overlaps =
        x < left + card.offsetWidth &&
        x + width > left &&
        y < top + card.offsetHeight &&
        y + height > top;
      if (overlaps) x = left - width - gap;
    }
    return { x, y };
  };

  const createDrive = async (options) => {
    const result = await driveModal.open({ isNew: true, takenNames: getTakenNames() });
    if (!result) return null;
    const { name, preset, parts } = result;
    const node = { name, position: placeDrive(options.node.position) };
    const drive = await world.spawnEntity("cd_drive", { node, config: { preset } });
    await drive.setParts(parts, world);
    refresh();
    return drive;
  };

  const createDisc = async (options) => {
    const result = await discModal.open({ isNew: true, takenNames: getTakenNames() });
    if (!result) return null;
    const node = { position: placeDisc(options.node.position) };
    const disc = await world.spawnEntity("gmod_wire_cd_disk", { node, config: result.settings });
    disc.load(result);
    refresh();
    return disc;
  };

  return {
    /** Classes that are set up in a window before they appear: class name -> create(options). */
    creators: new Map([
      ["cd_drive", createDrive],
      ["gmod_wire_cd_disk", createDisc]
    ]),

    async openDriveModal(drive) {
      const result = await driveModal.open({
        name: world.nodes.get(drive.id).name,
        preset: drive.config.preset,
        parts: drive.getPartRecords(world),
        disc: drive.disc
      });
      if (!result || !drive.valid) return;
      world.updateNode(drive.id, { name: result.name });
      // Another drive may not take this disc, and chips check a disc only when it comes in
      if (result.preset !== drive.config.preset) drive.ejectDisc(world);
      drive.config.preset = result.preset;
      await drive.setParts(result.parts, world);
      refresh();
    },

    async openDiscModal(disc) {
      const { config: settings, memory } = disc;
      const result = await discModal.open({ name: disc.getName(), settings, memory, takenNames: getTakenNames(disc) });
      if (!result || !disc.valid) return;
      const isOther = result.memory || DISC_SHAPE.some((key) => result.settings[key] !== settings[key]);
      if (isOther) takeOut(disc);
      disc.load(result);
      refresh();
    },

    /** Lets the user pick a disc for a drive. The one that is in it comes out. All of it is one step of the history. */
    async openDiscPicker(drive) {
      const discs = [...world.entities.values()]
        .filter(({ className, hostNodeId }) => className === "gmod_wire_cd_disk" && !hostNodeId)
        .map((disc) => ({
          name: world.nodes.get(disc.id).numberedName, settings: disc.config, sectors: disc.memory.size, key: disc.id, disc
        }));
      const findMisfit = (radius) => drive.findMisfit(radius);
      const picked = await discPicker.open({ driveName: world.getDisplayName(drive), discs, findMisfit });
      if (!picked || !drive.valid || (picked.disc && !picked.disc.valid)) return;
      const finish = history.begin();
      const created = [];
      let { disc } = picked;
      if (!disc) {
        const { position } = world.nodes.get(drive.id);
        const name = getFreeName(picked.name, getTakenNames());
        disc = await world.spawnEntity("gmod_wire_cd_disk", { node: { position }, config: picked.settings });
        disc.load({ ...picked, name });
        world.placeBeside(disc.id, drive.id); // there it is if the drive does not take it
        created.push(disc);
      }
      drive.ejectDisc(world);
      drive.insertDisc(disc, world);
      finish(created);
      refresh();
    },

    /** @param {{ track: number, sector: number }} spot the sector to show first */
    openSectorModal: (disc, spot) => sectorModal.open(getSectorSource(disc), spot),

    async saveDisc(disc) {
      await saveDisc({ name: disc.getName(), settings: disc.config, memory: disc.memory });
    }
  };
}
