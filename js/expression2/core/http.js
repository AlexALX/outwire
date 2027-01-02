import { bytesToString } from "../../wire/wirelib.js";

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

  const registerConstant = (name, value, type = null, description = "") => {
    if (lib && typeof lib.registerConstant === "function") {
      return lib.registerConstant(name, value, type, description);
    }
    const constants = registry?.constants;
    if (!constants) return null;
    const key = String(name).startsWith("_") ? String(name) : `_${name}`;
    const entry = { value, type: type || "", description };
    if (constants instanceof Map) constants.set(key, entry);
    else constants[key] = entry;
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
 * options.http sends the requests, see createCoreRegistry().
 * options.confirmHttpRequest({ url, chipId, source }) is asked before every request. If it resolves with
 * false, nothing is sent and the chip gets "event httpErrored". source: { code, includeFiles } of the chip.
 */
export function registerHttpExtension(e2, options = {}) {
  const { defineFn, registerCallback, registerEvent } = resolveE2Lib(e2);
  const { clock } = e2.world;

  const delaySec = Number.isFinite(options.delaySec) ? options.delaySec : 3;
  const timeoutSec = Number.isFinite(options.timeoutSec) ? options.timeoutSec : 15;
  const confirmRequest = options.confirmHttpRequest ?? (() => true);
  const sendRequest = options.http ?? null;

  const requests = new WeakMap();
  const runOnEnts = new WeakSet();

  const getPlayerKey = (state) => state?.player ?? state?.entity ?? state;

  const playerCanRequest = (state) => {
    const key = getPlayerKey(state);
    const preq = requests.get(key);
    if (!preq) return true;

    const t = clock.nowSec();
    if (preq.inProgress && typeof preq.tStart === "number" && (t - preq.tStart) >= timeoutSec) {
      return true;
    }
    if (!preq.inProgress && typeof preq.tEnd === "number" && (t - preq.tEnd) >= delaySec) {
      return true;
    }
    return false;
  };

  /** ENT:Execute() or ENT:ExecuteEvent(): an error stays in the chip, a removed one does nothing. */
  const triggerChip = (state, preq, eventName, eventArgs) => {
    const { context } = state.entity;
    if (!context) return;

    if (runOnEnts.has(state.entity)) {
      context.data.httpClk = preq;
      context.chip.execute();
      context.data.httpClk = null;
    } else {
      context.chip.executeEvent(eventName, eventArgs);
    }
  };

  defineFn("httpRequest(s)", (state, args) => {
    const url = String(args?.[0] ?? "");
    if (!playerCanRequest(state) || url === "") {
      state.throw?.("httpRequest cooldown!");
      return;
    }

    const key = getPlayerKey(state);
    const preq = {
      inProgress: true,
      tStart: null, // not sent yet: the time to answer the question does not count
      tEnd: 0,
      url,
      data: "",
      success: 0
    };
    requests.set(key, preq);

    const finish = (success, data) => {
      preq.tEnd = clock.nowSec();
      preq.inProgress = false;
      preq.data = data;
      preq.success = success;
    };

    const controller = new AbortController();
    let timerId = null;

    // As with http.Fetch() of the game any answer is a success, also "404 Not Found"
    Promise.resolve()
      .then(() => {
        if (!sendRequest) throw new Error("HTTP requests are not available");
        return confirmRequest({ url, chipId: state.chipId, source: state.source });
      })
      .then((allowed) => {
        if (!allowed) throw new Error("Not allowed by the user");
        preq.tStart = clock.nowSec();
        timerId = setTimeout(() => controller.abort(new Error("The site did not answer in time")), timeoutSec * 1000);
        return sendRequest(url, { signal: controller.signal });
      })
      .finally(() => clearTimeout(timerId))
      .then(
        (bytes) => {
          if (requests.get(key) !== preq) return;
          const contents = bytesToString(bytes);
          finish(1, contents);
          triggerChip(state, preq, "httpLoaded", [contents, bytes.length, url]);
        },
        (err) => {
          if (requests.get(key) !== preq) return;
          finish(0, "");
          triggerChip(state, preq, "httpErrored", [String(err?.message || err || "error"), url]);
        }
      );
  }, { cost: 20, ret: "" });

  defineFn("httpCanRequest():n", (state) => (playerCanRequest(state) ? 1 : 0), { cost: 5, ret: "n" });
  defineFn("httpClk():n", (state) => (state?.data?.httpClk ? 1 : 0), { cost: 5, ret: "n" });

  defineFn("httpData():s", (state) => {
    const preq = requests.get(getPlayerKey(state));
    return preq?.data ?? "";
  }, { cost: 5, ret: "s" });

  defineFn("httpSuccess():n", (state) => {
    const preq = requests.get(getPlayerKey(state));
    return preq?.success ?? 0;
  }, { cost: 5, ret: "n" });

  defineFn("httpRequestUrl():s", (state) => {
    const preq = requests.get(getPlayerKey(state));
    return preq?.url ?? "";
  }, { cost: 5, ret: "s" });

  defineFn("httpUrlEncode(s):s", (_state, args) => {
    const data = String(args?.[0] ?? "");
    const encoded = data.replace(/[^A-Za-z0-9 _~.-]/g, (ch) => {
      const hex = ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0");
      return `%${hex}`;
    });
    return encoded.replace(/ /g, "+");
  }, { cost: 5, ret: "s" });

  defineFn("httpUrlDecode(s):s", (_state, args) => {
    const data = String(args?.[0] ?? "").replace(/\+/g, " ");
    return data.replace(/%([0-9A-Fa-f]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
  }, { cost: 5, ret: "s" });

  defineFn("runOnHTTP(n)", (state, args) => {
    const ent = state?.entity;
    if (!ent) return;
    if ((Number(args?.[0]) || 0) !== 0) {
      runOnEnts.add(ent);
    } else {
      runOnEnts.delete(ent);
    }
  }, { cost: 5, ret: "" });

  registerCallback("destruct", (state) => {
    if (state?.entity) runOnEnts.delete(state.entity);
  });

  registerEvent("httpErrored", [
    ["Error", "s"],
    ["Url", "s"]
  ]);
  registerEvent("httpLoaded", [
    ["Body", "s"],
    ["Size", "n"],
    ["Url", "s"]
  ]);
}