# E2, Chips, the World and Entities

How a code becomes a chip, and what it works with. The rules that most tasks need are in [AGENTS.md](../AGENTS.md).

**The other E2:** the nodes page can run chips with the original code of Wiremod instead, `entity.chip` is a `LuaChip` then and has no `context`, `vars` or `program`. See
[original_e2.md](original_e2.md).

## Programs and Chips

- **From a code to a chip:** `createProgram(code, registry)` does preprocess → tokenize → parse → compile
  (`js/expression2/base/program.js`), `chip.upload(program)` runs the program (`js/expression2/chip/chip.js`),
  and `createChip(code, registry, options)` does both.
- **One `Chip` for all uploads:** its entity stays, while every start (an upload, a paste or `reset()`) makes
  a new `chip.context` with new variables, so read `chip.vars` again after it.
- **An error stays in its chip:** `execute()` and `executeEvent()` never throw. The program ends as in
  `ENT:Error()`, with everything that it has started (timers, sounds, signals), and `onError` gets the
  error. Only `upload()` throws, the error of the first run.
- **Errors say more than in the game** (`js/expression2/chip/places.js`): the statement or the call with its include file, from where the
  functions were called, and for quotas the loop, function or event that has used most of it. For this the compiler sets `state.trace`, and
  whatever is a part of a program calls `state.enter(spot)` and, only if all went well, `state.leave()`. What catches an error calls
  `unwind()`. Where the prf goes comes from samples, about 100 in a tick quota, so it costs nothing in between.
- **Libraries clean up after a chip** in the callback `destruct`, which comes before a reset, a new upload and
  the removal, and after an error. They run a chip by `context.chip.execute()` and `executeEvent()`.
- **E2 does not use the browser by itself:** pages give `createCoreRegistry()` what it needs as
  `sound`, `files`, `http` and `getScreenSize` (its comment describes them), and a `CircuitWorld`
  gets `playerInput` for the Wire Keyboard. Without them, as in scripts and tests, there is no sound,
  files are kept in memory and requests fail.
- **Pages ask before a chip sends a web request** (`confirmHttpRequest`, `js/ui/common/web_request_modal.js`). An answer for all requests of a
  chip is only for the code that has asked, with its include files: other chips can give it another one. The import of a blueprint forgets
  all answers. On the editor page the answer is for the tab that runs.
- **Why a request has failed** (`sendHttpRequest()`, `js/platform/http.js`): the browser only says "Failed to fetch", so a second request with `HEAD` and `no-cors` finds out whether
  the site is there. If it is, it does not allow other sites (CORS), otherwise there is no connection. Sites with `Cross-Origin-Resource-Policy` refuse the second one
  too and cannot be told from those that are not there, and the text says so. The chip gets the text in `event httpErrored`, and the console of the page shows it
  (`withFailureReport()`).
- **A circuit runs chips** if it has `e2: { registry, loadInclude }`, where `loadInclude` brings the files of
  `#include`. It takes the entities, the players and the constraints from the world of this registry.
- **Libraries reach the circuit through `registry.world.entities.circuit`**
  (`js/circuit/circuit_access.js`): wires, ports, new code for a chip, removal. It takes and gives
  entities, and it is null on pages without a circuit, where these functions have to do nothing.
- **A chip is run by two methods**, as in the original: `execute(fn)` (the main code or a lambda) and
  `executeEvent(name, args)`.
- **`expression2/` is `entities/gmod_wire_expression2/` of the original:** `chip/` is its `init.lua`, divided into
  modules, and `base/program.js` makes a program of a code, for chips, tests and editors.

## Functions of E2

- **Library registration:** every E2 library/function is registered in `js/expression2/core/`
  through `init.js` (`createCoreRegistry`). The compiler and the autocomplete take them from
  `registry.functions`.
- **`js/expression2/core/` mirrors `core/` of the original:** a function, operator, event or constant
  is in the file of the same name as in Lua (`core/custom/prop.lua` -> `core/custom/prop.js`), with the
  signature, the return type and the cost that it has there. Do not add files that the original does
  not have: helpers go to `js/wire/`, `js/world/` or `js/libs/`. Constants are made with
  `registry.__e2.registerConstant()`, and functions that exist for every type (of arrays, tables,
  wirelinks...) in a `postinit` callback, which sees all types.
- **The cost is what the game charges in the end.** For an `e2function` that is `__e2setcost()` of
  the original, for functions that Lua makes with `registerFunction()` it is 10 more and for
  operators made with `registerOperator()` 1 more, because the game adds that by itself. The compiler
  charges it when a block starts, so `state.spendPrf()` is only for what the original adds to
  `self.prf` while the function runs.
- **An output with an array or a table** goes through its wires in every execution that writes the variable, even the
  same list, or that changes the list in it ("vclk" of the original). A function that changes a list has to call
  `markListChanged(state, list)` for this.
- **Not ported on purpose:** the E2 library `npc`, `customPropSpawn()`, and functions for
  fire, trails and looks of models: the world has nothing they could work with. Of `weapon` and `damage` there are
  only the types and events, so that scripts with them compile. All 292 gates are there, so that every dupe works: those for weapons, NPCs, water
  and attachments output what the game does if there are none.
  What a gate cannot do here is in its `limit`, which the window "Choose a Gate" shows in the color of warnings.
  The same for functions and events of E2 is in `scripts/e2_limits.mjs`, for the E2 Helper and the suggestions. A function that does less here
  than in the game, or nothing, needs its line there, and `node scripts/build_e2_docs.mjs` after it. A gate with an id that nobody knows says "Invalid gate!".
- **Searches for entities** (`ents.Find...()`) are in `js/world/find_entities.js`, for E2, for the gates and for Lua.
- **E2 source files are `.txt`** with a header block (`@name`, `@persist`, ...). They are
  loaded as text and compiled in the browser.

## What Scripts Spawn

- **This is not a simulator of the game, and must not become one.** There is only what Wiremod and Starfall call, so that their scripts
  run. Nothing of it is drawn, and there are no files, models or textures of the game in the repository, nor its Lua code.
- **Props, seats and holograms** of `propSpawn()`, `seatSpawn()` and `holoCreate()` are made by `js/world/spawned.js`, for our E2
  and for the original one. They are entities with `isSpawned`: no card, no ports, and blueprints do not save them.
- **What belongs to one is on the entity:** place, angles, scale, color, material, model, parent and `boundsMin`/`boundsMax`. Keep it there: whoever
  wants to show them later needs nothing else.
- **Its size comes from the name of its model** (`js/libs/model_boxes.js`), where the name says it, as in those of PHX plates. Others are a box of a usual size.
- **There is no physics:** nothing falls, and a force changes the speed once (`applyForce()` and others in `entity_methods.js`), as the original does it, without moving anything.
  `applyAngForce()` is another one, because CD drives turn with it: their gear has the inertia of `getTurnedInertia()`, so that the original code, which pushes at two places, turns it as fast.
- **Whoever makes them removes them** when the chip goes, also if it makes them for the undo list, which nobody can use here. They go in the tick after `propDelete()`.

## The World and Its Time

- **The world is one object:** `registry.world` (`js/world/world.js`) has `clock`, `entities`, `players`,
  `localPlayer`, `constraints`, `chat` and `convars`. A library subscribes to what happens there
  (`world.players.on()`, `world.chat.onSay()`) and runs the chips by itself with
  `e2.triggerEvent()`, pages only tell the world what the user did.
- **There is one time, that of `world.clock`:** `CurTime()` of the original is `clock.nowSec()`, `timer.Simple()` and
  `timer.Create()` are `clock.createTimer()`, where 0 means the next tick, and `ENT:Think()` with `NextThink()` is
  `clock.onThink()`. A circuit thinks there too, so the button "Running" of the page stops everything. No `setTimeout()` and
  no `performance.now()` in libraries, except for functions about the real time (`realtime()`), the load of a chip
  and answers from outside (files, HTTP).
- **A tick is 15 ms**, as on most servers of the game (`e2js_tick_interval_ms`). Time goes on in
  `clock.step(ms)`, one tick, which pages call in a loop with `clock.start()` and tests by themselves. The loop
  makes up for ticks that came too late. Chips that talk a lot with data signals, which arrive in the next tick,
  count on this: with ticks of 50 ms ALX PC does not start.
- **The 3D world is the canvas seen from above:** `node.getWorldPlace()` makes the place of an
  entity of the position of its card (2 units per pixel, all at one height), and the entity
  gets it as `worldOrigin` and through `moveTo()`. It goes one way: E2 that moves an entity
  does not move its card. While a card is dragged its entity waits for the drop, except for
  classes with `movesWhileDragged`. Parts of a contraption stand where the contraption does.
- **Rangers only hit entities:** the world has no map, water or sky. An entity is its `collider`, or
  else the box of `boundsMin` and `boundsMax` (`js/world/util_trace.js`, `js/libs/trace.js`).

## Entities, Ports and Wires

- **Nodes and entities are different things:** a node (`js/circuit/circuit_node.js`,
  `world.nodes`) is what the user sees on the canvas, an entity (`js/entities/`,
  `world.entities`) does the work and does not know about its node. Whatever is only about the
  page (the position of the card, the name of the node, the view of its card) is a property in
  `NODE_PROPS`, which blueprints save as `node`; change it with `world.updateNode()`.
- **An entity is one object**, as in the game: `Entity` (`js/world/entities.js`, a number and a place) <-
  `WireEntity` (`js/wire/wire_entity.js`, ports) <- `BaseEntity` (`js/entities/`, what a node needs) <- the
  components. E2 works with the component itself (`entity(N)`, `Wl:entity()`), and a wirelink is no object of its
  own: it is the entity too. Values are only in `entity.inputs` and `entity.outputs`, do not make copies of them.
  What makes a component different in the world (`model`, `solid`, `boundsMax`...) is set in its constructor. It
  is in the world from `initialize()` to `destroy()`, a chip too, also before its code compiles; `entity.valid`
  is false after that. A contraption and the message of the day are not in the world (`static isInWorld = false`).
- **Two names for one entity:** `entity.entIndex` is its number in the world, the one that E2 sees, and
  `entity.id`, e.g. "gmod_wire_socket_12", is what wires and blueprints call it. The number in it is the
  EntIndex. Players and the world itself have no `id`.
- **Names follow the game:** `entity.wireName` (null by default, `world.setWireName()`) is
  "WireName" of the Namer tool and of E2 `setName()`, a chip has its `@name` instead, and
  `entity.getName()` is what E2 gets from `getName()`: without a name it is `static printName`,
  the `PrintName` of the original. The name of a node is only for the page, and so are the names
  of a contraption and of its parts. The page calls an entity by `world.getDisplayName(entity)`:
  the name of the node, or else `entity.getTipName()`, e.g. "Wire Socket [12]".
- **Values on wires are those of E2**, also of components: `makeVec()`, `makeVec2()`, `makeVec4()`, `new Angle()`,
  `toE2Array()` and `createE2Table()`, never a plain `{ x, y, z }`, and ports have the ids of E2 types ("r" is an
  array, "a" an angle). A port without a wire has the value of `createDefaultValue(type)` (`js/wire/types.js`).
- **Wires work at once**, as `WireLib.TriggerOutput()`: `entity.setOutput()` brings a value that has changed
  to all inputs that are wired to it before it returns, through chips, plugs and sockets, and a chip sets its outputs
  after every execution. A port does this only a few times per tick (`TriggerLimit` of the original), so wires in a
  circle come to an end. An input has only one wire: `world.connect()` puts a new one in the place of the old one,
  while an output can have many. `world.propagateWires()` is for what the user does on the page, also while it is paused.
- **Cells ("Hi-Speed")** are the methods `readCell()` and `writeCell()` of an entity. One without them has none.
- **Outputs with the entity itself**, "Entity" and "Wirelink", can be added to every entity and removed again
  (`SPECIAL_OUTPUTS` in `js/wire/wirelib.js`, `world.setSpecialOutput()`), and E2 knows them by the names of the game,
  "entity" and "wirelink". They stand behind all other outputs. An output of the entity's own can have the same name, so
  ask `entity.hasSpecialOutput()` and not `outputs.has()`.
- **Other ports for an entity that is there** come from `adjustPorts()`, as from `WireLib.AdjustInputs()`: ports
  with the same name and type keep their values, and special outputs stay.
- **All gates are one entity**, `gmod_wire_gate`, and `config.action` is the id of the gate in `js/wire/gates/`. An
  input counts only while it is wired. What both a gate and a function of E2 do is in `js/world/` or `js/wire/`.
