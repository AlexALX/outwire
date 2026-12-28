import { escapeHtml } from "../../common/escape_html.js";
import { E2_NAMES } from "./e2_names.js";
import { DIRECTIVES, KEYWORDS, PP_COMMANDS } from "./keywords.js";

const TRIGGER_MODES = new Set(["all", "none"]);

const BASE_TYPES = [
  "number", "string", "array", "table", "vector",
  "vector2", "vector4", "angle", "entity", "void"
];

const registryCache = new WeakMap();
const includeFuncsCache = new Map();
const INCLUDE_CACHE_MAX = 256;

export function span(cls, text) {
  return `<span class="tok-${cls}">${escapeHtml(text)}</span>`;
}

function buildTypeSet(registry) {
  const set = new Set();
  if (registry?.types instanceof Set || Array.isArray(registry?.types)) {
    for (const t of registry.types) {
      set.add(String(t).toLowerCase());
    }
  }
  // Libraries add types of their own, as "egpobject"
  for (const { name } of registry?.__e2?.getTypes() ?? []) set.add(name);
  for (let i = 0; i < BASE_TYPES.length; i++) {
    set.add(BASE_TYPES[i]);
  }
  return set;
}

// True when "function" at pos is a type annotation (after ":") or a return type
// (right after the "function" keyword), not the keyword itself.
function isFunctionTypePosition(line, pos, nextChar) {
  if (nextChar === "(") return false;
  const before = line.slice(0, pos);
  return /:\s*$/.test(before) || /(^|[^a-zA-Z0-9_])function\s+$/.test(before);
}

// True for the name in "function type meta:name(", which the original editor always colors as a
// user function, also when it is the name of a built-in one.
function isFunctionDeclaration(line, pos, nextChar) {
  return nextChar === "(" &&
    /^\s*function\s+(?:[a-z][a-zA-Z0-9]*\s+)?(?:[a-z][a-zA-Z0-9]*\s*:\s*)?$/.test(line.slice(0, pos));
}

function extractFuncName(raw) {
  if (typeof raw !== "string") return "";
  const noSig = raw.split("(")[0].trim();
  return noSig.includes(":") ? noSig.split(":").pop().trim() : noSig;
}

function addEntryToLookup(raw, exact, lower) {
  const name = extractFuncName(raw);
  if (!name) return;
  exact.add(name);
  const l = name.toLowerCase();
  if (!lower.has(l)) lower.set(l, name);
}

function collectFromCollection(col, exact, lower, depth = 0) {
  if (!col || depth > 3) return;

  if (col instanceof Set) {
    for (const item of col) {
      if (typeof item === "string") addEntryToLookup(item, exact, lower);
      else if (item && typeof item === "object") {
        addEntryToLookup(item.name || item.signature || item.sig || item.id, exact, lower);
      }
    }
  } else if (col instanceof Map) {
    for (const [key, val] of col.entries()) {
      addEntryToLookup(key, exact, lower);
      if (val instanceof Map || val instanceof Set || (val && typeof val === "object" && !val.fn)) {
        collectFromCollection(val, exact, lower, depth + 1);
      } else if (val && typeof val === "object") {
        addEntryToLookup(val.name || val.signature || val.sig, exact, lower);
      }
    }
  } else if (Array.isArray(col)) {
    for (const item of col) {
      if (typeof item === "string") addEntryToLookup(item, exact, lower);
      else if (item && typeof item === "object") {
        addEntryToLookup(item.name || item.signature || item.sig || item.id, exact, lower);
      }
    }
  } else if (typeof col === "object") {
    for (const [key, val] of Object.entries(col)) {
      // Operators, e.g. "op:mul(nn)", are not functions
      if (key.startsWith("op:")) continue;
      addEntryToLookup(key, exact, lower);
      if (val instanceof Map || val instanceof Set || (val && typeof val === "object" && !val.fn)) {
        collectFromCollection(val, exact, lower, depth + 1);
      } else if (val && typeof val === "object") {
        addEntryToLookup(val.name || val.signature || val.sig, exact, lower);
      }
    }
  }
}

function collectUserFunctionsFromSource(lines) {
  const names = new Set();
  let inBlockComment = false;
  let inMultiString = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let pos = 0;

    if (inBlockComment) {
      const endIdx = line.indexOf("]#");
      if (endIdx === -1) continue;
      pos = endIdx + 2;
      inBlockComment = false;
    } else if (inMultiString) {
      let closed = false;
      while (pos < line.length) {
        if (line[pos] === "\\" && pos + 1 < line.length) { pos += 2; continue; }
        if (line[pos] === '"') { pos++; closed = true; break; }
        pos++;
      }
      if (!closed) continue;
      inMultiString = false;
    }

    const trimmed = line.slice(pos).trimStart();
    if (!trimmed.startsWith("@") && !trimmed.startsWith("#include")) {
      const fnMatch = trimmed.match(
        /^function\s+(?:[a-zA-Z_][a-zA-Z0-9_]*\s+)?(?:[a-zA-Z_][a-zA-Z0-9_]*\s*:\s*)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/
      );
      if (fnMatch) names.add(fnMatch[1]);

      const eventMatch = trimmed.match(/^event\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
      if (eventMatch) names.add(eventMatch[1]);
    }

    while (pos < line.length) {
      const ch = line[pos];
      if (ch === "#") {
        if (line.slice(pos, pos + 2) === "#[") {
          const endIdx = line.indexOf("]#", pos + 2);
          if (endIdx === -1) {
            inBlockComment = true;
            break;
          }
          pos = endIdx + 2;
          continue;
        }
        break;
      }
      if (ch === '"') {
        pos++;
        let closed = false;
        while (pos < line.length) {
          if (line[pos] === "\\" && pos + 1 < line.length) { pos += 2; continue; }
          if (line[pos] === '"') { pos++; closed = true; break; }
          pos++;
        }
        if (!closed) {
          inMultiString = true;
          break;
        }
        continue;
      }
      pos++;
    }
  }

  return names;
}

function getCachedIncludeFuncs(src) {
  if (typeof src !== "string" || !src) return new Set();
  let cached = includeFuncsCache.get(src);
  if (cached) return cached;
  cached = collectUserFunctionsFromSource(src.replace(/\r\n?/g, "\n").split("\n"));
  if (includeFuncsCache.size >= INCLUDE_CACHE_MAX) {
    const firstKey = includeFuncsCache.keys().next().value;
    includeFuncsCache.delete(firstKey);
  }
  includeFuncsCache.set(src, cached);
  return cached;
}

function buildConstantLookup(constants) {
  const exact = new Set();
  if (!constants) return exact;

  if (constants instanceof Set || Array.isArray(constants)) {
    for (const k of constants) exact.add(String(k));
  } else if (constants instanceof Map) {
    for (const k of constants.keys()) exact.add(String(k));
  } else if (typeof constants === "object") {
    for (const k of Object.keys(constants)) exact.add(k);
  }
  return exact;
}

function getRegistryLookup(registry) {
  if (!registry || typeof registry !== "object") {
    return {
      types: buildTypeSet(null),
      constants: new Set(),
      builtins: new Set(),
      builtinsLower: new Map(),
      registryUserFuncs: new Set()
    };
  }

  let entry = registryCache.get(registry);
  if (!entry) {
    const builtins = new Set();
    const builtinsLower = new Map();
    collectFromCollection(registry.functions, builtins, builtinsLower);
    // By types: the names of the types themselves are not functions
    for (const methods of Object.values(registry.methods ?? {})) {
      collectFromCollection(methods, builtins, builtinsLower);
    }

    const registryUserFuncs = new Set();
    collectFromCollection(registry.userFunctions, registryUserFuncs, new Map());

    entry = {
      types: buildTypeSet(registry),
      constants: buildConstantLookup(registry.constants),
      builtins,
      builtinsLower,
      registryUserFuncs
    };
    registryCache.set(registry, entry);
  }
  return entry;
}

function getIncludeSourcesList(includeSources) {
  if (!includeSources) return null;
  if (includeSources instanceof Map) return Array.from(includeSources.values());
  if (Array.isArray(includeSources)) return includeSources;
  if (typeof includeSources === "object") return Object.values(includeSources);
  return null;
}

/**
 * E2 code as HTML, with the colors of the editor in the game. They are in css/expression2/e2_editor.css, for everything
 * inside of an element with the class "e2-code". A line of the code is a line of the HTML.
 * @param {string} source
 * @param {object} [names] what exists, all other names are red, as those of disabled extensions in the game: a
 *   registry of E2, or { types, functions, constants } with sets or arrays of names. All of Wiremod by default
 * @param {Map|object|string[]|null} [includeSources] codes of files from #include, for the functions in them
 * @returns {string}
 */
export function highlightE2(source, names = E2_NAMES, includeSources = null) {
  const {
    types: TYPES,
    constants: CONSTANTS,
    builtins: BUILTINS,
    builtinsLower: BUILTINS_LOWER,
    registryUserFuncs
  } = getRegistryLookup(names);

  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const USER_FUNCS = new Set(registryUserFuncs);

  for (const fnName of collectUserFunctionsFromSource(lines)) {
    USER_FUNCS.add(fnName);
  }

  const incList = getIncludeSourcesList(includeSources);
  if (incList) {
    for (let i = 0; i < incList.length; i++) {
      const incSrc = incList[i];
      if (typeof incSrc !== "string" || !incSrc) continue;
      for (const fnName of getCachedIncludeFuncs(incSrc)) {
        USER_FUNCS.add(fnName);
      }
    }
  }

  let blockComment = false;
  let multiString = false;
  const out = [];

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    let pos = 0;
    let lineHtml = "";
    let directiveMode = null;

    if (blockComment) {
      const endIdx = line.indexOf("]#");
      if (endIdx !== -1) {
        lineHtml += span("comment", line.slice(0, endIdx + 2));
        pos = endIdx + 2;
        blockComment = false;
      } else {
        out.push(span("comment", line));
        continue;
      }
    } else if (multiString) {
      let closed = false;
      while (pos < line.length) {
        if (line[pos] === "\\" && pos + 1 < line.length) { pos += 2; continue; }
        if (line[pos] === '"') { pos++; closed = true; break; }
        pos++;
      }
      lineHtml += span("string", line.slice(0, pos));
      if (!closed) {
        out.push(lineHtml);
        continue;
      }
      multiString = false;
    }

    if (pos === 0 && line.startsWith("@")) {
      const spaceIdx = line.indexOf(" ");
      const dir = spaceIdx === -1 ? line : line.slice(0, spaceIdx);
      const rest = spaceIdx === -1 ? "" : line.slice(spaceIdx);
      const mode = DIRECTIVES[dir];

      if (!mode) {
        out.push(span("directive", "@") + span("notfound", line.slice(1)));
        continue;
      }
      if (mode === "FULL") {
        const hashIdx = line.indexOf("#");
        if (hashIdx !== -1) {
          const commentPart = line.slice(hashIdx);
          if (commentPart.startsWith("#[") && !commentPart.includes("]#")) {
            blockComment = true;
          }
          out.push(span("directive", line.slice(0, hashIdx)) + span("comment", commentPart));
        } else {
          out.push(span("directive", line));
        }
        continue;
      }

      lineHtml += span("directive", dir);

      if (mode === "VARS") {
        const hashIdx = rest.indexOf("#");
        const varsPart = hashIdx === -1 ? rest : rest.slice(0, hashIdx);
        const commentPart = hashIdx === -1 ? "" : rest.slice(hashIdx);

        const parts = varsPart.split(/([,:[\]\s]+)/);

        for (const p of parts) {
          if (!p) continue;

          if (/^\s+$/.test(p)) {
            lineHtml += escapeHtml(p);
          } else if (/^[,:[\]\s]+$/.test(p)) {
            lineHtml += span("operator", p);
          } else if (/^[A-Z][a-zA-Z0-9_]*$/.test(p)) {
            lineHtml += span("variable", p);
          } else if (TYPES.has(p.toLowerCase())) {
            lineHtml += span("typename", p);
          } else {
            lineHtml += span("notfound", p);
          }
        }

        if (commentPart) {
          if (commentPart.startsWith("#[") && !commentPart.includes("]#")) {
            blockComment = true;
          }
          lineHtml += span("comment", commentPart);
        }

        out.push(lineHtml);
        continue;
      }

      directiveMode = mode; // "PARTIAL"
      line = rest;
      pos = 0;
    }

    if (pos === 0 && directiveMode === null) {
      const eventMatch = line.match(/^(\s*event)(\s+)([a-zA-Z_][a-zA-Z0-9_]*)(.*)$/);
      if (eventMatch) {
        lineHtml += span("keyword", eventMatch[1]);
        lineHtml += escapeHtml(eventMatch[2]);
        lineHtml += span("eventname", eventMatch[3]);
        line = eventMatch[4];
        pos = 0;
      }
    }

    while (pos < line.length) {
      const ch = line[pos];

      if (/\s/.test(ch)) {
        let end = pos + 1;
        while (end < line.length && /\s/.test(line[end])) end++;
        lineHtml += escapeHtml(line.slice(pos, end));
        pos = end;
        continue;
      }

      if (ch === "#") {
        if (line.slice(pos, pos + 2) === "#[") {
          const endIdx = line.indexOf("]#", pos + 2);
          if (endIdx !== -1) {
            lineHtml += span("comment", line.slice(pos, endIdx + 2));
            pos = endIdx + 2;
          } else {
            lineHtml += span("comment", line.slice(pos));
            blockComment = true;
            pos = line.length;
          }
          continue;
        }
        const rest = line.slice(pos);
        const ppMatch = rest.match(/^(#include)\b(.*)$/);
        const ppCommand = rest.match(/^#([^ ]*)(.*)$/);
        if (ppMatch) {
          lineHtml += span("keyword", ppMatch[1]) + span("ppcommandargs", ppMatch[2]);
        } else if (ppCommand && PP_COMMANDS.has(ppCommand[1])) {
          // Same as the original editor: a known preprocessor command is purple, its arguments grey
          lineHtml += span("ppcommand", "#" + ppCommand[1]);
          if (ppCommand[2]) lineHtml += span("ppcommandargs", ppCommand[2]);
        } else {
          lineHtml += span("comment", rest);
        }
        pos = line.length;
        continue;
      }

      if (ch === '"') {
        let end = pos + 1;
        let closed = false;
        while (end < line.length) {
          if (line[end] === "\\" && end + 1 < line.length) { end += 2; continue; }
          if (line[end] === '"') { end++; closed = true; break; }
          end++;
        }
        lineHtml += span("string", line.slice(pos, end));
        if (!closed) multiString = true;
        pos = end;
        continue;
      }

      const numMatch = line.slice(pos).match(/^(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)/);
      if (numMatch) {
        lineHtml += span("number", numMatch[0]);
        pos += numMatch[0].length;
        continue;
      }

      const idMatch = line.slice(pos).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
      if (idMatch) {
        const word = idMatch[0];
        const lower = word.toLowerCase();
        const nextChar = line[pos + word.length] || "";

        if (directiveMode === "PARTIAL") {
          if (TRIGGER_MODES.has(word)) {
            lineHtml += span("directive", word);
          } else if (/^[A-Z]/.test(word)) {
            lineHtml += span("variable", word);
          } else if (TYPES.has(lower)) {
            lineHtml += span("typename", word);
          } else {
            lineHtml += span("notfound", word);
          }
        } else if (CONSTANTS.has(word)) {
          lineHtml += span("constant", word);
        } else if (/^_[A-Z][A-Z_0-9]*$/.test(word)) {
          lineHtml += span("notfound", word);
        } else if (word === "This") {
          lineHtml += span("typename", word);
        } else if (word === "_" || /^[A-Z]/.test(word)) {
          // A capital letter always makes a variable, also when a type has the same name (Array),
          // and so does the "_" discard placeholder (acceptIdent in the original editor)
          lineHtml += span("variable", word);
        } else if (word === "function" && isFunctionTypePosition(line, pos, nextChar)) {
          // "function" used as a type (X:function, function function f()) is a typename,
          // same as istype() in the original editor
          lineHtml += span("typename", word);
        } else if (KEYWORDS.has(word)) {
          lineHtml += span("keyword", word);
        } else if (isFunctionDeclaration(line, pos, nextChar)) {
          lineHtml += span("userfunction", word);
        } else if (TYPES.has(lower) && nextChar !== "(") {
          lineHtml += span("typename", word);
        } else if (BUILTINS.has(word)) {
          lineHtml += span("function", word);
        } else if (USER_FUNCS.has(word)) {
          lineHtml += span("userfunction", word);
        } else {
          const correctName = BUILTINS_LOWER.get(lower);
          if (correctName && nextChar === "(") {
            for (let k = 0; k < word.length; k++) {
              const cls = correctName[k] === word[k] ? "function" : "notfound";
              lineHtml += span(cls, word[k]);
            }
          } else {
            lineHtml += span("notfound", word);
          }
        }

        pos += word.length;
        continue;
      }

      const opMatch = line.slice(pos).match(/^(\.\.\.|<<=|>>=|<<|>>|\*\*|->|\+\+|--|==|!=|<=|>=|&&|\|\||[+\-*/%]=?|[:?.,()[\]{}<>!~^&|])/);
      if (opMatch) {
        lineHtml += span("operator", opMatch[0]);
        pos += opMatch[0].length;
        continue;
      }

      // The original editor colors every other character (=, $, ...) as an operator
      lineHtml += span("operator", ch);
      pos++;
    }

    out.push(lineHtml);
  }

  return out.join("\n");
}