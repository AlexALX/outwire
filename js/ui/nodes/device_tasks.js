// js/ui/nodes/device_tasks.js
// Files with discs and DHDDs for the page: they are read and written in a worker, so that the simulation does not stop.

// Only the worker uses these modules. But Ctrl+F5 renews just the files of the page, so
// without the imports the worker could go on with an old version from the cache.
import "../../circuit/dhdd_files.js";
import "../../circuit/disc_files.js";

// A transfer can stall for good or break, e.g. because of the web shield of an antivirus,
// so it is tried again. The second time is long enough for a slow connection. In ms.
const TIMEOUTS = [4000, 30000];

let worker = null;
let lastId = 0;
const waiting = new Map(); // id -> { resolve, reject }

function startWorker() {
  worker = new Worker(new URL("./device_worker.js", import.meta.url), { type: "module" });
  worker.addEventListener("message", ({ data: { id, result, error } }) => {
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error === undefined) resolve(result);
    else reject(new Error(error));
  });
  worker.addEventListener("error", (e) => {
    worker.terminate();
    worker = null; // the next task starts a new one
    for (const { reject } of waiting.values()) reject(new Error(e.message || "Cannot start the worker."));
    waiting.clear();
  });
}

function run(task, ...args) {
  if (!worker) startWorker();
  return new Promise((resolve, reject) => {
    lastId += 1;
    waiting.set(lastId, { resolve, reject });
    worker.postMessage({ id: lastId, task, args });
  });
}

/** See readDiscs() in disc_files.js. */
export const readDiscs = (bytes, fileName, blanks) => run("readDiscs", bytes, fileName, blanks);

/** See writeDisc() in disc_files.js. */
export const writeDisc = (disc, format) => run("writeDisc", disc, format);

/** See readDhdds() in dhdd_files.js. */
export const readDhdds = (bytes) => run("readDhdds", bytes);

/** See writeDhdds() in dhdd_files.js. */
export const writeDhdds = (memory, format) => run("writeDhdds", memory, format);

/** A file that comes with the project. @param {string} url with a name that says what it is @returns {Promise<ArrayBuffer>} */
export async function download(url) {
  const file = decodeURIComponent(url.split("/").pop());
  let cause;
  for (const timeout of TIMEOUTS) {
    let res, content;
    try {
      res = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(timeout) });
      content = await res.arrayBuffer();
    } catch (err) {
      cause = err;
      continue;
    }
    if (!res.ok) throw new Error(`Cannot load ${file}: ${res.status}`);
    return content;
  }
  throw new Error(`Cannot load ${file}. Try again.`, { cause });
}
