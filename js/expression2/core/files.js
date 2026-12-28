import { isDataFile, MAX_LOAD_KB } from "../../libs/files.js";
import { createMemoryFiles } from "../../libs/memory_files.js";
import { bytesToString, toE2Array } from "../../wire/wirelib.js";

function resolveE2Lib(e2) {
  if (!e2) {
    throw new TypeError("E2 library instance is required");
  }
  const hasLibApi = typeof e2.defineFunction === "function";
  const lib = hasLibApi ? e2 : e2.__e2 || e2.registry?.__e2 || null;
  const registry = hasLibApi ? e2.registry : e2.registry || e2;

  const defineFn = (signature, fn, opts = {}) => {
    const cost = opts.cost ?? 0;
    const ret = opts.ret ?? "";
    if (lib && typeof lib.setCost === "function" && opts.cost !== undefined) {
      lib.setCost(cost);
    }
    if (lib && typeof lib.defineFunction === "function") {
      return lib.defineFunction(
        {
          signature,
          ret,
          rets: ret,
          cost,
          nodiscard: Boolean(opts.nodiscard),
          noreturn: Boolean(opts.noreturn),
          deprecated: opts.deprecated || null
        },
        fn
      );
    }
    throw new TypeError("e2.defineFunction is not a function");
  };

    const registerConstant = (name, value, type = "n", description = "") => {
        const raw = String(name ?? "");
        const key = raw.startsWith("_") ? raw : `_${raw}`;
        const entry = { value, type, description };

        const targets = [
            registry?.constants,
            lib?.registry?.constants
        ].filter(Boolean);

        const uniqueTargets = [...new Set(targets)];
        for (const target of uniqueTargets) {
            if (target instanceof Map) target.set(key, entry);
            else target[key] = entry;
        }

        return entry;
    };

  const registerCallback = (hookName, cb) => {
    if (lib && typeof lib.registerCallback === "function") {
      return lib.registerCallback(hookName, cb);
    }
    if (registry?.callbacks?.[hookName]) {
      registry.callbacks[hookName].push(cb);
    }
  };

  const registerEvent = (name, args = [], constructor = null, destructor = null, description = "") => {
    if (lib && typeof lib.registerEvent === "function") {
      return lib.registerEvent(name, args, constructor, destructor, description);
    }
    if (registry?.events) {
      registry.events[name] = { name, args, constructor, destructor, description, listening: [] };
    }
  };

  return { defineFn, registerConstant, registerCallback, registerEvent };
}

/**
 * As file.Find() of the game: names of the files in a folder, then of its folders with "/" at the end. The game only shows .txt there,
 * here it is every type that fileLoad() reads.
 */
function getNamesInFolder(paths, folder) {
  const files = new Set(), folders = new Set();
  for (const path of paths) {
    if (!path.toLowerCase().startsWith(folder.toLowerCase())) continue;
    const [name, ...rest] = path.slice(folder.length).split("/");
    if (rest.length > 0) folders.add(`${name}/`);
    else if (isDataFile(name)) files.add(name);
  }
  return [...[...files].sort(), ...[...folders].sort()];
}

/**
 * options.files keeps the files, see createCoreRegistry().
 * options.onFileWritten({ name, path, chipId }) is called after every fileWrite() and fileAppend().
 */
export function registerFileExtension(e2, options = {}) {
  const { defineFn, registerConstant, registerCallback, registerEvent } = resolveE2Lib(e2);

  const maxTransferKb = Number.isFinite(options.maxSizeKb) ? options.maxSizeKb : MAX_LOAD_KB;
  const maxQueue = Number.isFinite(options.maxQueue) ? options.maxQueue : 5;

  const FILE_UNKNOWN = 0;
  const FILE_OK = 1;
  const FILE_TIMEOUT = 2;
  const FILE_404 = 3;
  const FILE_TRANSFER_ERROR = 4;

  const files = options.files ?? createMemoryFiles();

  const isValidPath = options.isValidPath || ((filename) => {
    if (typeof filename !== "string" || !filename) return false;
    return !filename.includes("..") && !filename.startsWith("/") && !filename.startsWith("\\");
  });
  // E2Lib.isValidFileWritePath() of the game, which is also for files that are read
  const isValidFile = (path) => isValidPath(path) && isDataFile(path);

  // Wiremod only puts "e2files/" before the name (cl_files.lua), and the game takes "//" for "/",
  // so "/dir/file.txt" is the same file as "dir/file.txt". Events still get the name as it was given.
  const toE2FilesPath = (name) => name.replace(/\/+/g, "/").replace(/^\//, "");

  for (const [name, val] of [
    ["FILE_UNKNOWN", FILE_UNKNOWN],
    ["FILE_OK", FILE_OK],
    ["FILE_TIMEOUT", FILE_TIMEOUT],
    ["FILE_404", FILE_404],
    ["FILE_TRANSFER_ERROR", FILE_TRANSFER_ERROR]
  ]) {
    registerConstant(name, val, "n");
  }

  const playerQueues = new WeakMap();
  const runOn = {
    file: { name: "", ents: new WeakMap(), status: FILE_UNKNOWN },
    list: { dir: "", ents: new WeakMap() }
  };

  const getPlayerKey = (state) => state?.player ?? state?.entity ?? state;

  const ensureBuckets = (state) => {
    const key = getPlayerKey(state);
    let bucket = playerQueues.get(key);
    if (!bucket) {
      bucket = {
        uploads: Object.assign([], { last: {} }),
        downloads: Object.assign([], { last: {} }),
        lists: Object.assign([], { last: {} })
      };
      playerQueues.set(key, bucket);
    }
    return bucket;
  };

  const byteLen = (str) => new TextEncoder().encode(String(str ?? "")).length;

  // A chip that was removed while its file was on the way has no context any more
  const executeEvent = ({ context }, name, args) => context?.chip.executeEvent(name, args);
  /** Runs the main code with self.data[key] for the functions like fileClk(). */
  const executeWith = ({ context }, key) => {
    if (!context) return;
    context.data[key] = true;
    context.chip.execute();
    context.data[key] = null;
  };

  const executeUploadResult = (state, bucket, entry, status) => {
    const ent = entry.ent;
    if (ent) {
      runOn.file.name = entry.name;
      runOn.file.status = status;
      bucket.uploads.last = entry;

      if (status === FILE_OK) {
        executeEvent(ent, "fileLoaded", [entry.name, entry.data]);
      } else {
        executeEvent(ent, "fileErrored", [entry.name, status]);
      }
      if (runOn.file.ents.get(ent)) executeWith(ent, "runOnFile");

      runOn.file.name = "";
      runOn.file.status = FILE_UNKNOWN;
    }

    const idx = bucket.uploads.indexOf(entry);
    if (idx !== -1) bucket.uploads.splice(idx, 1);
    if (bucket.uploads.length > 0) {
      queueMicrotask(() => processNextUpload(state, bucket));
    }
  };

  const processNextUpload = (state, bucket) => {
    const entry = bucket.uploads[0];
    if (!entry || entry.uploading || entry.uploaded) return;

    entry.uploading = true;
    Promise.resolve()
      .then(() => files.read(entry.path))
      .then(
        (raw) => {
          entry.uploading = false;
          if (raw === null || raw === undefined) {
            executeUploadResult(state, bucket, entry, FILE_404);
            return;
          }
          const isBinaryFile = raw instanceof Uint8Array;
          const data = isBinaryFile ? bytesToString(raw) : raw;
          const size = isBinaryFile ? raw.length : byteLen(data);
          if (size > maxTransferKb * 1024) {
            executeUploadResult(state, bucket, entry, FILE_TRANSFER_ERROR);
            return;
          }
          entry.data = data;
          entry.uploaded = true;
          executeUploadResult(state, bucket, entry, FILE_OK);
        },
        () => {
          entry.uploading = false;
          executeUploadResult(state, bucket, entry, FILE_TRANSFER_ERROR);
        }
      );
  };

  const processNextDownload = (state, bucket) => {
    const entry = bucket.downloads[0];
    if (!entry || entry.started) return;
    entry.started = true;

    queueMicrotask(() => {
      files.write(entry.path, entry.data, entry.append);
      entry.downloaded = true;
      entry.downloading = false;
      bucket.downloads.last = entry;

      if (entry.ent) executeEvent(entry.ent, "fileWritten", [entry.name, entry.data]);

      const idx = bucket.downloads.indexOf(entry);
      if (idx !== -1) bucket.downloads.splice(idx, 1);
      if (bucket.downloads.length > 0) {
        processNextDownload(state, bucket);
      }
      options.onFileWritten?.({ name: entry.name, path: entry.path, chipId: state.chipId });
    });
  };

  const processNextList = (state, bucket) => {
    const entry = bucket.lists[0];
    if (!entry || entry.uploading) return;
    entry.uploading = true;

    Promise.resolve()
      .then(() => files.list(entry.folder))
      .then(
        (paths) => {
          entry.data = toE2Array(getNamesInFolder(paths, entry.folder));
          entry.uploaded = true;
          entry.uploading = false;
          bucket.lists.last = entry;

          const ent = entry.ent;
          if (ent) {
            runOn.list.dir = entry.dir;
            executeEvent(ent, "fileList", [entry.dir, entry.data]);
            if (runOn.list.ents.get(ent)) executeWith(ent, "runOnFileList");
            runOn.list.dir = "";
          }

          const idx = bucket.lists.indexOf(entry);
          if (idx !== -1) bucket.lists.splice(idx, 1);
          if (bucket.lists.length > 0) {
            processNextList(state, bucket);
          }
        },
        (error) => {
          entry.uploading = false;
          const message = error instanceof Error ? error.message : String(error);
          state.throw?.(`Failed to list files: ${message}`);
          const idx = bucket.lists.indexOf(entry);
          if (idx !== -1) bucket.lists.splice(idx, 1);
          if (bucket.lists.length > 0) processNextList(state, bucket);
        }
      );
  };

  defineFn("fileLoad(s):n", (state, args) => {
    const filename = String(args?.[0] ?? "");
    const path = toE2FilesPath(filename);
    const bucket = ensureBuckets(state);
    if (bucket.uploads.length >= maxQueue) {
      state.throw?.("You've reached the file upload limit!");
      return 0;
    }
    if (!isValidFile(path)) {
      state.throw?.(`Invalid file name/path: ${filename}`);
      return 0;
    }
    bucket.uploads.push({
      name: filename,
      path,
      uploading: false,
      uploaded: false,
      data: "",
      ent: state.entity
    });
    if (bucket.uploads.length === 1) {
      processNextUpload(state, bucket);
    }
    return 1;
  }, { cost: 100, ret: "n" });

  defineFn("fileCanLoad():n", (state) => (ensureBuckets(state).uploads.length < maxQueue ? 1 : 0), { cost: 3, ret: "n", nodiscard: true });
  defineFn("fileLoadQueued():n", (state) => ensureBuckets(state).uploads.length, { cost: 3, ret: "n", nodiscard: true });

  defineFn("fileLoaded():n", (state) => {
    const pfile = ensureBuckets(state).uploads.last;
    return pfile && !pfile.uploading && pfile.uploaded ? 1 : 0;
  }, { cost: 5, ret: "n", deprecated: "Use the file events instead" });

  defineFn("fileLoading():n", (state) => (ensureBuckets(state).uploads.last?.uploading ? 1 : 0), { cost: 5, ret: "n", deprecated: "Use the file events instead" });
  defineFn("fileStatus():n", () => runOn.file.status ?? FILE_UNKNOWN, { cost: 5, ret: "n", deprecated: "Use the file events instead" });

  defineFn("fileName():s", (state) => {
    const pfile = ensureBuckets(state).uploads.last;
    return pfile && pfile.uploaded && !pfile.uploading ? pfile.name : "";
  }, { cost: 5, ret: "s", deprecated: true });

  defineFn("fileRead():s", (state) => {
    const pfile = ensureBuckets(state).uploads.last;
    return pfile && pfile.uploaded && !pfile.uploading ? pfile.data : "";
  }, { cost: 10, ret: "s", nodiscard: true, deprecated: "Use the file events instead" });

  defineFn("fileMaxSize():n", () => maxTransferKb, { cost: 3, ret: "n" });
  defineFn("fileCanWrite():n", (state) => (ensureBuckets(state).downloads.length < maxQueue ? 1 : 0), { cost: 3, ret: "n" });
  defineFn("fileWriteQueued():n", (state) => ensureBuckets(state).downloads.length, { cost: 3, ret: "n", nodiscard: true });

  const enqueueWrite = (state, args, append) => {
    const filename = String(args?.[0] ?? "");
    const path = toE2FilesPath(filename);
    const data = String(args?.[1] ?? "");
    const bucket = ensureBuckets(state);

    if (bucket.downloads.length >= maxQueue) {
      state.throw?.("You've reached the file write limit!");
      return -1;
    }
    if (!isValidFile(path)) {
      state.throw?.(`Invalid file name/path: ${filename}`);
      return -1;
    }
    if (byteLen(data) > maxTransferKb * 1024) {
      state.throw?.("File is too large to send!");
      return -1;
    }
    if (append && byteLen(data) === 0) return 0;

    bucket.downloads.push({
      name: filename,
      path,
      data,
      started: false,
      downloading: true,
      downloaded: false,
      append,
      ent: state.entity
    });
    processNextDownload(state, bucket);
    return byteLen(data);
  };

  defineFn("fileWrite(s,s):n", (state, args) => enqueueWrite(state, args, false), { cost: 100, ret: "n" });
  defineFn("fileAppend(s,s):n", (state, args) => enqueueWrite(state, args, true), { cost: 100, ret: "n" });

  defineFn("fileList(s):n", (state, args) => {
    const dir = String(args?.[0] ?? "");
    const path = toE2FilesPath(dir);
    const bucket = ensureBuckets(state);
    if (bucket.lists.length >= maxQueue) {
      state.throw?.("You've reached the file list download limit!");
      return 0;
    }
    if (path && !isValidPath(path)) {
      state.throw?.(`Invalid file name/path: ${dir}`);
      return 0;
    }
    bucket.lists.push({
      dir,
      folder: path.slice(0, path.lastIndexOf("/") + 1), // of "a/b" the game lists "a/"
      data: [],
      uploading: false,
      uploaded: false,
      ent: state.entity
    });
    if (bucket.lists.length === 1) {
      processNextList(state, bucket);
    }
    return 1;
  }, { cost: 100, ret: "n" });

  defineFn("fileCanList():n", (state) => (ensureBuckets(state).lists.length < maxQueue ? 1 : 0), { cost: 3, ret: "n", nodiscard: true });
  defineFn("fileListQueued():n", (state) => ensureBuckets(state).lists.length, { cost: 3, ret: "n", nodiscard: true });

  defineFn("fileLoadedList():n", (state) => {
    const plist = ensureBuckets(state).lists.last;
    return plist && !plist.uploading && plist.uploaded ? 1 : 0;
  }, { cost: 5, ret: "n", nodiscard: true, deprecated: "Use the file events instead" });

  defineFn("fileLoadingList():n", (state) => (ensureBuckets(state).lists.last?.uploading ? 1 : 0), { cost: 5, ret: "n", nodiscard: true, deprecated: "Use the file events instead" });
  defineFn("fileReadList():r", (state) => {
    const plist = ensureBuckets(state).lists.last;
    return plist && plist.uploaded && !plist.uploading ? plist.data : [];
  }, { cost: 5, ret: "r", nodiscard: true, deprecated: "Use the file events instead" });

  defineFn("runOnFile(n)", (state, args) => {
    runOn.file.ents.set(state.entity, (Number(args?.[0]) || 0) !== 0);
  }, { cost: 5, ret: "", deprecated: "Use the file events instead" });

  defineFn("fileClk():n", (state) => (state?.data?.runOnFile ? 1 : 0), { cost: 5, ret: "n", deprecated: "Use the file events instead" });
  defineFn("fileClk(s):n", (state, args) => (state?.data?.runOnFile && runOn.file.name === args?.[0] ? 1 : 0), { cost: 5, ret: "n", deprecated: "Use the file events instead" });

  defineFn("runOnList(n)", (state, args) => {
    runOn.list.ents.set(state.entity, (Number(args?.[0]) || 0) !== 0);
  }, { cost: 5, ret: "", deprecated: "Use the file events instead" });

  defineFn("fileListClk():n", (state) => (state?.data?.runOnFileList ? 1 : 0), { cost: 5, ret: "n", deprecated: "Use the file events instead" });
  defineFn("fileListClk(s):n", (state, args) => (state?.data?.runOnFileList && runOn.list.dir === args?.[0] ? 1 : 0), { cost: 5, ret: "n", deprecated: "Use the file events instead" });

  registerCallback("construct", (state) => {
    ensureBuckets(state);
  });

  registerCallback("destruct", (state) => {
    const ent = state?.entity;
    if (!ent) return;
    runOn.file.ents.delete(ent);
    runOn.list.ents.delete(ent);

    const bucket = ensureBuckets(state);
    for (const queue of [bucket.uploads, bucket.lists]) {
      for (let i = queue.length - 1; i >= 0; i--) {
        if (queue[i].ent === ent) queue.splice(i, 1);
      }
    }
  });

  registerEvent("fileErrored", [["FilePath", "s"], ["Status", "n"]]);
  registerEvent("fileLoaded", [["FilePath", "s"], ["Data", "s"]]);
  registerEvent("fileWritten", [["FilePath", "s"], ["Data", "s"]]);
  registerEvent("fileList", [["Path", "s"], ["Contents", "r"]]);
}