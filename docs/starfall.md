# Starfall

StarfallEx runs here as its original Lua code, in an interpreter that is compiled to WebAssembly. It is not rewritten in JavaScript as E2 was: what this
project adds is the game around it. The rules that most tasks need are in [AGENTS.md](../AGENTS.md).

**State:** the interpreter with its wrapper, the original files by `npm run fetch-sf`, the functions of the game for both sides and the server, the chip with its
ports and wires, screens and HUDs that are linked to it, AdvDupe2 files in both directions, and on the nodes page the cards and the window for its codes. Both sides run:
what the client draws is on the cards, in the scene and in windows. Chips can make props, seats, holograms and constraints, which are in the world and are not drawn. Sounds from the Internet (`bass`) are not there.

## Lua

- **`external/lua51/`** is the build of [lua51_glua](https://github.com/AlexALX/lua51_glua) by AlexALX: Lua 5.1 with the syntax of Garry's Mod and the behavior of
  LuaJIT that its code counts on. `npm run fetch-sf` and `npm run fetch-wire` bring the files of its newest release and take them only if they have the hashes that
  GitHub tells for them. To try an own build, copy `build/lua51.mjs` and `build/lua51.wasm` of `make wasm` there.
- **Nothing imports it directly**, because it can be missing: who starts Lua gives the option `loadLua`, on the page `loadLua()` of `js/ui/lua/lua_files.js`,
  which loads and compiles the `.wasm` once for both sides.
- **`js/glua/lua_state.js`** is all that other files use: `createLuaState({ loadLua })`, then `run()`, `load()`, `globals`, and a `LuaRef` for what
  Lua keeps itself (tables, functions). It knows nothing of the game or of Starfall, and needs no page, so it works in Node and in workers too.
- **Every state is a module of its own** with its own memory. What is above `memoryLimit` is the error "not enough memory" in the script.
- **Strings are bytes in Lua.** They become texts with `decodeByteText()`, as in the rest of the project, and the same bytes again on the way back.
- **Errors of Lua are exceptions of WebAssembly** that go through the functions of JavaScript in between. Code between two calls of Lua must not stop them:
  only `lua_state.js` has to do with that, everything else gets a `LuaError` and can catch it.
- **A function that Lua gets is never forgotten** as long as the state lives. Make them once, not for each call.
- **Scripts that take too long** are stopped by the quota of Starfall itself, a count hook. It works inside of the library functions of Lua too.

## The Game Around It

`js/glua/` has it for all original addons. The other one is Wiremod, see [original_e2.md](original_e2.md): what is changed there has to work for both.

**Starfall is an option:** a project without `external/starfallex/` and `external/lua51/` has no Starfall chips and needs nothing of it. Its entities are in `ENTITY_CLASSES` as all others, so a circuit with them keeps them, but they only run with
the option `starfall` of `CircuitWorld`. The nodes page offers new ones only if the files are there.

`startStarfall()` of `js/starfallex/starfall.js` starts the original files in a **realm**, one side of the game:

```js
const realm = await createRealm({ world, loadLua, scripts, onPrint, onError, onMessage }); // scripts: Map of path in lua/ -> code
startStarfall(realm);
realm.startEntity(ent, "starfall_processor"); // an entity of the world gets the code of this class
```

| File in `js/glua/game/` | What it has |
| --- | --- |
| `realm.js` | `Realm`: a Lua state around a world. What happens in the world becomes a hook |
| `system_api.js`, `entity_api.js`, `wire_api.js`, `file_api.js` | Functions of JavaScript for our Lua: time, console, HTTP and sounds, entities by their number, ports with their values, and files |
| `client_api.js`, `render_api.js` | The same, only for the client: keys, chat and notes, and what draws |
| `data_files.js` | The folder `data/` of the game, one for both sides |
| `net_message.js` | Messages between the sides, bit by bit |
| `constants.js` | Numbers of the engine, and of keys |
| `lua/` | The functions of the game in Lua: `values.js` (types, vectors, angles, matrices), `standard.js` (additions to string, table, math), `systems.js` (hook, timer, net, util, http), `files.js` (library `file`), `entities.js` (entities, players, traces, classes and what they inherit, `duplicator`, the end of a paste), `wire.js` (WireLib, only on the server), `drawing.js` (surface, render, cam, draw, materials, meshes) and `client.js` (input, chat, notes, pictures of screens), both only on the client |

- **Our own code only:** never copy Lua of Garry's Mod, what a function has to do comes from its documentation. The Lua is in texts of JavaScript modules, so that
  it also works on a static host: no backticks and no `${` in it.
- **Server and client are two realms** that share nothing but messages (`onMessage` of one, `receive()` of the other), so a client could move to a worker.
- **`host`** is the table that our Lua files share, they get it as `...`. Scripts must never get it.
- **The sandbox:** scripts get no function or object of JavaScript, so neither the page nor what the browser has saved. Four walls, each one has to hold alone:
  - Scripts have neither `_G` nor `host` nor the real `debug`. A few functions of `host` that only calculate get to them through StarfallEx, the test has
    their list. Lua refuses compiled code (`string.dump()`), which could break its memory.
  - `lua_state.js` makes an error of a function of JavaScript in a result. `list[name]` with a name of a script would otherwise give it `constructor`, and with that
    `Function()`. Functions for Lua are only handed over in `globals.set()` and as arguments of `run()` and `call()`.
  - A function of `host` that looks something up by a name has a list of the names (`FIELDS` in `entity_api.js`), a `Map` or an object without a prototype. It never
    returns whatever an object has under this name.
  - The Content Security Policy of the pages has no `'unsafe-eval'` and no `'unsafe-inline'` for scripts. Never add them. The only exception is
    `'unsafe-eval'` in Safari before 16, see `script_policy.js` below. Texts of chips get into HTML with `escapeHtml()`.

  `tests/unit/lua_sandbox.test.mjs` tries to get out, also with everything that only our own files have. Requests need the permission of the user, only go to `http:` and
  `https:` and have no cookies. Commands of the console that do something with the page are registered with `isForUser`, scripts cannot run them.
- **What a value is** (`type()`, `TypeID()`, `isentity()`) comes from a private list of metatables in `values.js`. A new type is made with `host.new_kind()`.
- **An entity is one table for each number** while it exists. The place, mass and so on are always those of the world, nothing is copied. After its removal it
  equals `NULL`.
- **Owners:** Starfall asks a prop protection (`CPPI`) who may change an entity, ours has the same rule as chips of E2.
- **Errors:** in hooks, timers and messages they go to `onError`. Errors and texts of chips are messages of Starfall: `starfall_error`, `starfall_print`.
- **What the world does not have** (bones, sequences, water) gives what an entity without them gives: see `constants()` and `silent()` in `entities.js`. `unsupported()`
  is an error for the script.
- **Not there:** `concmd()` is always blocked.

## Props, Holograms And Constraints

The libraries `prop`, `hologram` and `constraint` are the original ones, with their limits (4 props in a second, 200 holograms, 600 constraints). What they make is described in
[original_e2.md](original_e2.md) and `js/world/spawned.js`: a place, an owner and the name of a model. Nothing falls, turns by its speed or is drawn, `holo:draw()` neither.

- **Holograms of the server** exist for the client too. `Entity:Spawn()` tells it with the message `outwire_spawned`, and the client gives the entity its own part of the class if it
  has one (Wiremod has none there). What `NetworkVarNotify()` has registered hears of values that come from the server, before they are set.
- **Holograms of the client** (`ents.CreateClientside()`) are only on its side: `EntityWorld.addLocal()` gives them negative numbers, and neither E2 nor the server finds them. They can have
  parents and go with them. For scripts their number is -1, and `Entity()` does not take negative ones.
- **A value keeps its kind** (`isentity()`) when `debug.setmetatable()` gives it another metatable, which the original does with these holograms.
- **Constraints** are no entities here, but `Entity.IsValid()` knows them, and `SF.CallOnRemove()` is changed in `starfall.js` so that the original hears of their end.
- **Owners:** `GAMEMODE:PlayerSpawnedProp()` and the others set them, as a prop protection does.
- **Cannot be made:** `prop.createCustom()` (meshes), `prop.createRagdoll()`, `prop.createComponent()` (screens and HUDs need a card) and `prop.createSent()`, which has no list of classes. All of them are an
  error that the script can catch.

## Chips And Wires

- **`Starfall`** of `starfall.js` (a `LuaAddon`, see `js/glua/lua_addon.js`) has all chips of a world in two realms, the server and the client, which start with the first one (about 170 ms). It loads the files with `loadScripts()`,
  compiles codes, and brings errors and printed texts to where they belong. It also carries the messages between both sides: what one sends in a tick
  the other one gets at the beginning of the next, as in the game. So a text of `print()` is in the chat one tick later.
- **The entities are the original ones:** `LuaEntity` (`js/entities/lua_entity.js`) is an entity whose class is in Lua (`entities/<className>/`), and `startLua()` gives it this code.
  It only has what the circuit needs to know: the codes, the ports, the link. A new class of Starfall needs its name in `CLASSES` of `starfall.js`, its files in
  `STARFALL_FILES`, and a subclass.
- **`starfall_component.js`** has the screen and the HUD. A link is made by `SF.LinkEnt()`, and its message `starfall_processor_link` tells the card of it, whoever
  has made the link. The user does it in the inspector, or puts the cards together: "Starfall Link"
  gives them connectors, see [boards_and_cables.md](boards_and_cables.md). As in the original a chip can have many components, and a component has one chip.
- **A paste goes as in the game**, for blueprints, undo and AdvDupe2 files: chips get their codes (`load()`), components go through `ENT:PostEntityPaste()`, and then the hook
  `AdvDupe_FinishPasting` starts all chips at once (`finishPaste()`), which hear "dupefinished". So `chip():getUserdata()` works too, blueprints have it in `dupeInfo`.
- **`js/entities/starfall_processor.js`** is the chip in a circuit. It has the codes by their paths (`files`, `mainFile`), all includes too, because the original
  gets them from the player in this way. Errors are in `lastError` and `lastTraceback`.
- **The CPU time** on the card and in the status line of the editor page (`describeCpu()`) is that of `ENT:GetOverlayText()`: both sides with the average time and its percent of
  their limit, "None" if nothing runs there, "Errored" with the last values after an error. Starfall measures it by itself, here it is only read, four times in a second as in the original.
- **Ports come from the running code** (`wire.adjustPorts()`), not from its first lines as in E2. So a blueprint also has the ports: they are there before the wires, and the
  code runs when all is wired.
- **`ENT.Inputs`, `ENT.Outputs`, `ReadCell()` and `WriteCell()`** of every entity are read from the world when somebody asks for them (`host.live_fields`), E2 chips and all
  components have them for Lua too. A list of ports is made again only after the ports have changed.
- **Values are converted** in `wire_api.js` and `lua/wire.js`, arrays and tables as a copy. Types that Starfall does not know (matrices, complex numbers) are an error
  for the script, as in the original.

## Client Side

- **Who is who:** the client is `world.localPlayer`. It is a game for one (`game.isSinglePlayer()`), so keys are only heard as the game does it there. Values of `SetNW...()`, `SetNW2...()`,
  `NetworkVar()` and `SetGlobal...()` go to it with the message `outwire_shared`, only when they have changed.
- **`js/glua/render/`** draws and knows neither Lua nor a page: `renderer.js` keeps the state of the libraries of the game (targets, cameras, matrices, stencil, blending) and turns
  everything into triangles, `webgl_device.js` is the only file with WebGL 2, `text.js` has the letters, `materials.js` what shaders and parameters of materials mean, `shapes.js` boxes, spheres and beams,
  `matrix.js` the calculations. Without a renderer scripts run, and nothing is to be seen.
- **Few calls:** all that has the same look goes to the graphics card together, with places that are calculated before. This is what scripts need that draw a picture with `setViewPort()` and
  `clear()` for each pixel: about 1 us for a pixel. What is new in the state has to go through `set()` and the other methods, or it is drawn with the old one.
- **Textures have their first row at the top**, render targets too. A screen has two pixels for each of its own, so that it stays sharp with zoom.
- **A frame** (`StarfallView`, `js/ui/nodes/starfall_view.js`): `startFrame()` runs "renderoffscreen", `drawScreen()` what `ENT:DrawTranslucent()` of a screen does, `drawHud()` the hooks of the HUD.
  Only canvases that somebody can see get a picture, and only when the time of the world goes on. `host.begin_picture()` starts each with a clean state.
- **The pointer** on a screen sets the eyes of the player right in front of that place (`pointAt()`), so the original code finds its cursor by itself. A click holds the key E and uses the screen.
- **A HUD** shows up on its card for whoever has used it, as a picture of 1280 x 720. All HUDs show the same. Until then a click on the card of a linked one uses it (`linkedPress`),
  after that "Use (E)" in the inspector takes it away, as with an EGP HUD. Both have cards as wide as those of screens (`isHud`).
- **Materials of the game** are not there: `materials.js` has those that scripts usually take (plain colors, gradients), others are white. Models are never drawn.
- **Pictures from the Internet** (`setTextureURL()`) and `http.get()` ask the user first. The browser only lets through what the other site allows (CORS), the game has no such rule;
  errors say so, see `js/platform/http.js` in [e2_runtime.md](e2_runtime.md). "data:" works too.
- **Files** of scripts (`file.write()`) are in `sf_filedata/` among those of the user, see the window "Files and Sounds". Lua does not wait, so `loadStarfallFiles()` (`js/ui/lua/starfall_files.js`) reads
  all of them before the first chip, and follows what the user changes. What is written outside of that folder (permissions) is lost with the page.

## AdvDupe2 Files

- **`js/libs/starfall_dupe.js`** reads a chip (`readStarfallChip()`: main file, codes, userdata; also the old formats) and writes it as version 4.3.
- **As circuits:** see [canvas.md](canvas.md). Wires of a chip are in its `SFDupeInfo`, not in `WireDupeInfo` as those of everything else (`getInfoPath()` of `dupe_fields.js`),
  and links of screens in their `SFLink`.
- **In the window for the codes:** `language.dupes` (`DupeCodes`, `languages/e2_dupes.js` and `starfall_dupes.js`) is what the import and the export have to know of the chips of a language.
  Each language keeps its own last file.

## Colors of the Code

- **They are those of the editor of StarfallEx**, not those of E2: `highlightStarfall()` (`js/ui/editor/starfall/syntax_starfall.js`) has the rules of its `SyntaxColorLine()` in the same
  order, also where that is odd: `local` has another kind before `function`, a comma has no kind, a function of the environment that is not called is "notfound". Do not "repair" it.
- **Names** of libraries, methods, constants and directives are in `starfall_names.js`, which `node scripts/build_starfall_names.mjs <folder of StarfallEx>` writes: the original
  reader of its comments (`docs.lua`) runs for it in our Lua. It has all of them, not only those that work here.
- **The theme** is `css/starfall/starfall_editor.css`: the kinds are classes `sf-...`, their colors are `--sf-...`, which the class `starfall-theme` sets together with the
  variables of the text field. `language.theme` puts this class on the tabs, the field and the windows that compare. Another theme of `themes.lua` only needs other values.
- **The main file** of a chip has the color of its language in lists and tabs: `--main-file`, which `data-language` of a window sets.

## Suggestions And The Starfall Helper

The windows are those of E2, see [editor.md](editor.md). What they ask is in `js/ui/editor/starfall/`, `starfall_assist.js` puts it together:

- **`starfall_docs.js`** has what every function, method, hook, constant and directive is for, from the comments of StarfallEx. `node scripts/build_starfall_docs.mjs <folder of
  StarfallEx>` writes it: after a new version, after a new file in `STARFALL_FILES`, and after a change of `scripts/starfall_limits.mjs`. It has 460 KB and is only loaded with the
  first suggestion or the helper. What is in a file that is not in `external/starfallex/` is "only in the game": no suggestion, and in the helper behind a switch.
- **What does nothing here says it**, in the color of warnings in both, as with E2. The texts are in `scripts/starfall_limits.mjs`. A new stub in `js/glua/game/lua/` (`silent()`,
  `constants()`, `unsupported()`) needs a line there for the functions of Starfall that use it, and a hook that the world runs from now on loses its line. The same file corrects
  the side of functions whose comment does not say it. Tests look in real chips whether everything that is suggested is there, and whether "Always 0 here" is true.
- **Lua has no types in its code**, so `lua_context.js` only follows what is easy to see: literals, what functions return in the docs, fields of tables, arguments of hooks, `self` in
  `function Foo:bar()`. It knows no scopes: a name with values of two types has none. A value without a type gets methods of all types, but only with a letter of their name.
- **The side of a file** (`--@server`, `--@client`) puts what is only on the other one to the end of the list, it is not hidden: `if CLIENT` is not followed.
- **A hook** is written with its whole function, and the brackets of this function show what it gets.
- **Warnings of a chip** (`limit_warnings.js`): `findLimitWarnings()` looks in the code of a chip and of its files for the functions and hooks with such a text, and for those that only
  the game has. Each one is once per file, at its first place. It only reads the code: a method counts if the type of its value can be seen, names of the user and a library
  that the code replaces do not. The window of the nodes page shows them after an upload, while the user types and as soon as it opens (`warnsAtOnce` of a `ChipKind`), the
  editor page after "Run". If the descriptions cannot be loaded there are no warnings, and the chip runs anyway.

## The Editor For Other Projects

`js/starfall_editor.js`, `starfall_editor_completion.js` and `starfall_editor_helper.js` are the editor, the suggestions and the helper alone, without Lua, StarfallEx and E2, a test
checks that. `npm run build:starfall` puts them and their styles into `dist_starfall/`. How to use them is in [use_in_projects.md](use_in_projects.md), how the parts belong
together in [editor.md](editor.md).

## On the Page

- **`StarfallScripts`** (`js/ui/lua/starfall_scripts.js`) has the original files: their list is `external/starfallex/manifest.json`, which is empty and not missing if a site
  has none. The files and the Lua module are only loaded for the first chip. `npm run build` takes the folder along if it is there,
  and packs its files into one `codes.json`, see `packed_files.js` in [build_and_tests.md](build_and_tests.md).
- **WebAssembly needs `'wasm-unsafe-eval'`** in the Content Security Policy of a page. It does not allow `eval()`. `nodes.html` and `editor.html` get it from
  `js/platform/script_policy.js`, their first script: Safari before 16 does not know this word and refuses WebAssembly, so it alone gets `'unsafe-eval'`.
  A page does not start without a policy (`removeLoadNote()`). `tests.html` runs no Lua and has a stricter one in its HTML.
- **Browsers without WebAssembly or its exceptions** (`canRunLua()` of `lua_addon.js`): `start()` fails before anything is loaded, chips keep this as their error and can still be
  edited, and the page says it once in a window (`warnOfStarfall()`). Nothing of E2 needs WebAssembly.
  `nodes.html?nowasm` shows the page as such a browser does. The switch to the original Wiremod says it in its window.
- **The window for the codes** is the one of E2 (`code_modal.js`), see [editor.md](editor.md). `starfall_chips.js` is what it has to know of Starfall, `starfall_language.js` what its
  files have to. The files of the user are in a database of their own (`e2js.starfall`), as `data/starfall/` of the game, and the files of the site are a few examples of StarfallEx
  and the codes of ALX PC (`samples/starfall/`, with a list of its own).
- **A file from the Internet** (`--@include <address> as <name>`) is no file here. A click on an error or a warning in it opens the code that the chip has got, in a tab without a
  file: the editor page remembers these codes of each start (`onWebFiles`), the nodes page takes them from the chip.
- **On the editor page** (`editor.html?language=starfall`, see [editor.md](editor.md)) `starfall_runner.js` has a `CircuitWorld` with nothing but the chip. Each start makes a new one,
  and a stop removes it with all that it has made. It takes included files with their changes that are not saved, as the editor of StarfallEx does. Errors of chips are written
  into the console by Starfall itself, so the page only adds those from before the chip runs (`isPrinted`).
  The page needs `'wasm-unsafe-eval'` in its Content-Security-Policy, as `nodes.html`.
- **Both pages make their `Starfall`** with `createPageStarfall()` of `js/ui/lua/page_starfall.js`.
- **A chip gets all its files with the upload** (`collectFiles()` of `js/ui/editor/starfall/include_files.js`): `--@include`, `--@includedata`, `--@includedir` and files from the Internet, which
  ask the user first. It does what `SF.FileLoader` does in the game, also with files that are opened and not saved: there is no question about them, unlike with E2. A path is looked for
  beside the file that has it, and then from the top.
- **While the user types** `Starfall.check()` looks for mistakes in the syntax and the directives of all these files, without running them.

- **A file that a chip includes by its address** (`getWebNames()`) is no difference to the files here if there is none with its name: the window does not show "Download from
  Chip" because of it. The original only leaves out files that are the same on the disk, and opens all others in tabs.

## Original Files

`scripts/fetch_sources.mjs` has the list of files (`STARFALL_FILES`), they come to `external/starfallex/` with the same paths as in `lua/` of the addon. Never
change them: if something does not work, the functions of the game around them have to. A new library only needs its name in the list, because
`sflib.lua` loads all files that it finds.

Not taken, because there is nothing here that they could work with:

| Files | Why |
| --- | --- |
| `editor/`, `toolscreen.lua`, `weapons/`, other files of `autorun/` | Editor and tools of the game. What `sf_init.lua` does is in `starfall.js` |
| `libs_sh/`: `darkrp2`, `effect`, `npc`, `physenv`, `usercmd`, `vr` | No 3D view, physics, NPCs or game modes |
| `libs_sv/`: `navmesh`, `nextbot`, `prop_sent`, and the entity `starfall_prop` | The same |
| `libs_cl/` other than `file`, `material`, `notification` and `render` | Sounds from the Internet, the voice of players, sockets, controllers and others that need the game or a module for it |

`physobj`, `vehicles`, `weapons` and `surfaceinfo` are there only for their types, `entities` and `players` do not load without them.

## Later

- **A screen on `editor.html`:** a tab of the output with a linked `starfall_screen`, drawn by `StarfallView`. What scripts draw can only be seen on the nodes page now.
