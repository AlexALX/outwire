// js/ui/nodes/device_worker.js
// Reads and writes files with discs and DHDDs next to the page, see device_tasks.js.

import { readDhdds, writeDhdds } from "../../circuit/dhdd_files.js";
import { readDiscs, writeDisc } from "../../circuit/disc_files.js";

const TASKS = { readDiscs, writeDisc, readDhdds, writeDhdds };

self.addEventListener("message", ({ data: { id, task, args } }) => {
  try {
    self.postMessage({ id, result: TASKS[task](...args) });
  } catch (err) {
    self.postMessage({ id, error: err?.message || String(err) });
  }
});
