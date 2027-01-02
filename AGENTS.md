# AGENTS.md — Project Map & Coding Rules for Outwire

This file is the authoritative guide for AI coding agents working in this repository. Read it before making any changes. It has the rules
that most tasks need; the details of each area are in `docs/`.

## Read Before You Change

| What you work on | Read first |
| --- | --- |
| Compiler, chips, E2 functions, the world, entities, wires, gates | [docs/e2_runtime.md](docs/e2_runtime.md) |
| Starfall, Lua in the browser, its chips on the page | [docs/starfall.md](docs/starfall.md) |
| E2 chips that run the original Lua code of Wiremod | [docs/original_e2.md](docs/original_e2.md) |
| E2 editor on both pages: files, tabs, E2 window, errors and warnings, page of the tests | [docs/editor.md](docs/editor.md) |
| Any window, menu, hint, text size, phones and touch screens | [docs/ui.md](docs/ui.md) |
| Canvas of the nodes page: cards, zoom, undo, port values, beams, keyboard | [docs/canvas.md](docs/canvas.md) |
| Plugs, sockets, typed connectors, cables, cords, boards, slots | [docs/boards_and_cables.md](docs/boards_and_cables.md) |
| Tests, manifests, `serve.js`, fetched folders, original sources, build and deploy | [docs/build_and_tests.md](docs/build_and_tests.md) |
| Where a file is, or where a new one goes | [docs/layout.md](docs/layout.md) |

After a change, update the file in `docs/` that describes it, and `docs/layout.md` after new files. Only what most tasks need goes here.

## What This Project Is

**Outwire** (`e2_js` or `e2js` during the development, which is still the name in storage keys and convars: never rename those, saved data of visitors would be lost) is a browser-based JavaScript implementation of the Garry's Mod Wiremod **Expression 2 (E2)** language: a full compiler pipeline,
a runtime that emulates the game world, an in-browser code editor (`editor.html`), a node/circuit (Rete) graph editor (`nodes.html`) and a
test runner (`tests.html`). It runs entirely client-side; `serve.js` is only a local dev server.

## How To Run

Node 24 or newer must be installed; nothing else is needed. Everything is plain ES modules loaded directly by the browser, there is no
lint config.

```powershell
npm run serve                     # dev server, http://127.0.0.1:8080/editor.html, nodes.html and tests.html
npm test                          # all unit tests, up to eight files at once
npm test cables touch             # only files with these words in their names
node scripts/run_e2_tests.mjs     # E2 tests
node scripts/compare_e2.mjs       # the same codes in the original E2 of Wiremod and in ours: results and costs
node scripts/build_e2_names.mjs   # after new functions of E2: writes js/ui/editor/expression2/e2_names.js
node scripts/build_e2_docs.mjs    # after them too: writes js/ui/editor/expression2/e2_docs.js
npm run build                     # dist/ for a static host, only this needs npm install
npm run fetch                     # brings the folders of other repositories (needs git)
npm run fetch-sf                  # brings what Starfall chips need, without it there are none
npm run fetch-wire                # brings the original E2 for the slow mode of the nodes page and for compare_e2.mjs
npm run fetch-all                 # all three of them together
```

## Target Architecture

The folders of `js/` are layers, so that E2 can run without the pages. From the bottom to the top:

| Folder in `js/` | What it is responsible for |
| --- | --- |
| `libs/` | Helpers that know neither the world nor E2. `libs/lua/`: what Lua does in another way than JavaScript, `libs/alx_pc/`: what only ALX PC has |
| `world/` | What the game does for its addons: entities, players, constraints, time and timers, chat, convars, names of keys |
| `wire/` | The common part of Wiremod: ports and their types, wirelinks, EGP, fonts, gates |
| `expression2/` | The language (`base/`), its functions (`core/`) and the chip (`chip/`) |
| `glua/` | Lua as WebAssembly with the functions of the game, for original addons. `expression2/` does not know it |
| `starfallex/`, `wiremod/` | What runs the original code of StarfallEx and of the E2 of Wiremod in it. They, `glua/` and `expression2/` do not know each other, only `glua/` is known to both |
| `entities/`, `contraptions/` | Components: ports and cards |
| `circuit/` | Wires, nodes and blueprints, without drawing them |
| `ui/` | Pages (`*_page.js`), `common/`, `editor/` (codes, what it knows of a language is in `editor/languages/`, `editor/expression2/` and `editor/starfall/`), `tests/` and `nodes/` (canvas and its windows) |

Beside them are `platform/` (sound, files, IndexedDB, HTTP and the keyboard of the browser), `vendor/`, and `index.js`, `editor.js`,
`editor_completion.js`, `editor_helper.js` and the same three as `starfall_editor*.js` for other projects, which nothing in `js/` imports. Outside of `js/`: `css/`, `samples/`, `tests/unit/`, `tests/expression2/`, `scripts/`.

- **Imports go down only:** a file imports from its own layer or from those above it in the table.
  `tests/unit/layers.test.mjs` checks this rule and the next four. If it fails, the code is in a wrong
  place or has to get something as an option.
- **`libs/alx_pc/` is an addition that nothing needs**, everything works as in Wiremod without it. Only the files that the test lists
  may import it.
- **`platform/` is imported by pages (`js/ui/*_page.js`) and scripts only.** Everything else gets it as an option.
- **Inside of `expression2/`:** `base/` and `core/` do not import each other, and `chip/` stands above both. What both need is in
  `wire/` (types) or comes with the registry.
- **Inside of `ui/editor/`:** `expression2/` knows nothing of a page, `field/` (the text field) nothing of its options in `assist/` (suggestions, E2 Helper):
  other projects load them only if they want them.
- **Every `createCoreRegistry()` and `createE2()` is an instance of its own:** what belongs to a world is in `registry.world` or in the
  registry, never in a variable of a module or in a `static` that changes.
- **The name of the game** is only where scripts, dupes or blueprints need it (`gmod_wire_*` classes).

## Rules That Are Easy To Break

E2 and the world, see [docs/e2_runtime.md](docs/e2_runtime.md):

- **Match the original.** `original_sources/wire/lua/` is the Lua code of Wiremod, the source of truth. `js/expression2/core/` has the same
  files as its `core/`, with the same signatures, return types and costs: no other files there, helpers go to `js/wire/`, `js/world/`
  or `js/libs/`. `original_sources/` is read-only, git-ignored, and nothing may need it to run.
- **Cost:** that of `__e2setcost()`, 10 more for functions that Lua makes with `registerFunction()`, 1 more for `registerOperator()`.
- **Values on wires are those of E2** (`makeVec()`, `new Angle()`, `toE2Array()`, `createE2Table()`), never a plain `{ x, y, z }`. They are
  only in `entity.inputs` and `entity.outputs`, do not make copies.
- **Time is `world.clock`:** no `setTimeout()` and no `performance.now()` in libraries. A tick is 15 ms.
- **A function that changes a list** calls `markListChanged(state, list)`.
- **A library cleans up after a chip** in its callback `destruct`. `execute()` and `executeEvent()` never throw, only `upload()` does.
- **A node is what the user sees, an entity does the work** and does not know about its node. What is only about the page is in `NODE_PROPS`.

Pages, see [docs/ui.md](docs/ui.md), [docs/canvas.md](docs/canvas.md) and [docs/editor.md](docs/editor.md):

- **Windows** are made with `createDialog()` and `drawHeader()`, questions with `askConfirm()` and `askText()`, never with `confirm()` and
  `prompt()` of the browser: those stop the circuit.
- **No `title` for hints**, but `data-hint` and `data-hint-key`. A button with only an icon needs an `aria-label`.
- **Text sizes** come from `--text-...` and `--card-...`, not in pixels. Pages are `100dvh` high, not `100vh`.
- **Touch screens** have no keys: whatever only a key does needs a button or a line in a menu too. A new button of a toolbar
  needs `data-overflow`. Look at a new part of a window at 390 x 844 and at 844 x 390 too.
- **What the user changes on the canvas** goes through the undo history: `history.track()`, `begin()` or `addCreated()`.
- **What changes a card or the place of its ports** calls `refreshReadouts()` or `redrawWires()`. Never use `display: none` for cards off
  the screen or for tabs with code, and never set the transform of the canvas by yourself.
- **A code by its path** comes from `read()` or `readInclude()` of `CodeFiles`, never from `fetch()`; look for its opened tab first.
- **Files and windows around a code** ask `files.language` and never call functions of E2 by themselves: Starfall uses them too.
- **A new component** needs a line in `component_kinds.js`.

Everything else, see [docs/build_and_tests.md](docs/build_and_tests.md):

- **The oldest browsers** are Safari 15.4 (the target is an iPhone 7 with iOS 15.8), Chrome 109 and Firefox 115, see "Browsers" in the same file. What is
  newer needs a replacement in `js/platform/old_browsers.js` or `css/old_browsers.css`. Never use a lookbehind in regular expressions or nested CSS.
- **Code has to work on a static host too:** no features of Vite in `js/`, paths relative to the page (`./samples/...`, not
  `import.meta.url`), nothing may need `serve.js`, and the case of file names matters.
- **`external/`, `samples/discs/`, `samples/expression2/alx_pc/` and `samples/starfall/alx_pc/`** are git-ignored copies of other repositories: changes have to be made
  there, `npm run fetch` (`npm run fetch-sf` for Starfall, `npm run fetch-wire` for the original E2) replaces them here. Discs and dupes are binary, although they are called `.txt`.
- **Security:** `serve.js` validates e2files paths, and runs unit tests only for its own page and only files of `tests/unit/`. Keep that.
- **Tests:** what a script can check with `assert()` in its first execution is an E2 test in `tests/expression2/` and has to pass in the
  game too. The rest (ticks, inputs, other entities, the page) is a unit test in `tests/unit/`.

## Coding Rules (MANDATORY)

### Language rule — ENGLISH ONLY
- **All comments, documentation, log/error message strings, and UI text MUST be written in
  English.** Never use Russian or any other language in code.
- Legacy Russian comments found in existing files (mostly in `js/expression2/core/*.js`
  and `css/*.css`) must be translated to English the next time the file is edited.
- Code identifiers, file names, and API names stay in English regardless.

### General conventions
- **JavaScript:** ES modules with named imports/exports, 2-space indent, double quotes for
  strings, semicolons at end of statements. File names are `snake_case.js`, scripts that only Node runs
  are `scripts/snake_case.mjs`. No other languages for tools and scripts, everything runs on Node.
- **CSS:** class names `kebab-case`, section comments in English.
- **HTML:** attributes in double quotes; `lang="en"` on `<html>`; all visible text English.
- Keep modules small and single-purpose; in `js/expression2/core/` follow the files of the
  original.
- A new file goes to the layer that it belongs to, see Target Architecture.
- Do not modify `js/vendor/` unless the task explicitly requires it.
- Code, sounds or other files of somebody else have to be added to `licenses/README.md` with
  their license.
- Do not introduce new runtime dependencies or build tools; the project is dependency-free,
  Vite is only for the build of the published site.

### Workflow rules for agents
- Read the relevant module and its file in `docs/` before editing; match the existing style exactly.
- **Never search or read files outside the project folder.** Everything needed is inside it.
- After editing host JS code, run the related `tests/unit/*.test.mjs` files that touch
  the changed area (`npm test <words>`), and all of them at the end (`npm test`); after changes in `js/expression2/` also `node scripts/run_e2_tests.mjs`,
  and after new files or imports `tests/unit/layers.test.mjs`.
- Verify changes: open the affected page via `serve.js` or run the Node tests.
- Never rename or move top-level directories without an explicit request.
