# The Original E2

The editor page can run its chip, and the nodes page all E2 chips, screens, parts of CD drives and a few other components with the original Lua code of Wiremod instead of `js/expression2/`. The rules that most tasks need are in [AGENTS.md](../AGENTS.md), the
interpreter and the game around it are described in [starfall.md](starfall.md): Starfall and Wiremod use the same ones, `js/glua/`.

**It is a mode for comparisons, never a replacement.** It behaves as the version of Wiremod that was fetched, also if that is newer than the E2 of this project, but it is
slow. Both have to work, and nothing of `js/expression2/` may need it. Everything that says something about this mode to the user says that it is slow.

**State:** chips with all types on wires, cells, files, HTTP, sounds, timers, events, include files, blueprints, `remoteUpload()` and `remoteSetCode()`, errors with their places, EGP
Screens, EGP HUDs, Wire, Text, Digital and Console Screens, CD Disks, CD Locks, CD Rays, Constant Values, Buttons, Indicators, Two-way Radios, DHDDs, Plugs, Sockets, Keyboards, Data Transferers and Satellite Dishes, props, seats, holograms, constraints and effects as far as the world has them, see
[e2_runtime.md](e2_runtime.md). **Not there:** what needs more of the game, such as weapons, NPCs, damage, `customPropSpawn()` and physics.

## How Slow

Measured in Node 24: numbers 6, texts 5, arrays 10 and vectors 13 times slower than `js/expression2/`. To start Lua with Wiremod takes 1.3 s, of which 1 s is the preprocessor of Wiremod for `e2function` (`ExtPP.Pass2()`). Its results are kept (`preprocessed` in `boot.js`),
so the next start takes 0.3 s: after the switch on a page, and in tests, which share them (`PREPROCESSED` of `test_wiremod.mjs`); to compile the GPU of ALX PC 1.5 s. The Full PC
needs 0.3 to 0.9 ms for a tick of 15 ms, about three times as much as usual, and 90 MB in Lua plus its garbage. So circuits run well, and big calculations do not.

## Its Parts

| File | What it has |
| --- | --- |
| `js/glua/lua_addon.js` | `LuaAddon`: both sides of the game with their messages and entities. `Starfall` and `Wiremod` are such addons, each with Lua states of its own |
| `js/wiremod/boot.js` | `startWiremod()`: what `wire_load.lua` does for E2, and what only Wiremod needs of the game |
| `js/wiremod/wiremod.js` | `Wiremod`: all chips of a world, and our Lua around the class of the chip |
| `js/wiremod/lua_chip.js` | `LuaChip`: for the entity the same as `Chip`, with `isLua`. Turns errors into texts as our compiler writes them, so that windows find their places |
| `js/wiremod/lua_part.js` | `LuaPart`: an entity of the circuit whose class in Lua does the work |
| `js/entities/original_class.js` | `withOriginalClass()`: what such an entity has in JavaScript, above all the ports of its class in Lua |
| `js/wiremod/lua_screen.js` | `LuaScreen`, a `LuaPart`: a screen or an EGP HUD in both sides, its cursor and its picture |
| `js/wiremod/includes.js` | Collects include files, which the original wants all at once |
| `js/ui/common/e2_mode.js` | The switch on both pages: menu "View", a button in the status line, which always says what runs, the window with the warning. `CIRCUIT_MODE` and `CHIP_MODE` are their texts and where the browser remembers it |
| `js/ui/editor/page/original_runner.js` | The chip of the editor page in this mode, `switched_runner.js` has it and our own one |
| `js/ui/lua/lua_files.js` | Loads the files of an addon and the interpreter, for Starfall too |
| `js/ui/lua/lua_renderer.js` | Makes what draws on the page, for Starfall too |

- **`external/wiremod/`** comes from `npm run fetch-wire` (`WIREMOD_FILES` in `scripts/fetch_sources.mjs`), with the interpreter. The files are never changed: what they
  lack of the game goes to `js/glua/game/` if other addons can use it, or else to `GAME` in `boot.js`. Without the folder the switch is hidden.
- **A browser without WebAssembly or its exceptions** still shows the switch (`E2Mode.canRun`), but the choice is disabled, and the window and the menu say why. `nodes.html?nowasm` and `editor.html?nowasm` show it.
- **One switch for the whole circuit:** `CircuitWorld.setWiremod(wiremod)`, `null`: the E2 of this project. All chips start again and lose their variables, and the other
  classes change to their code. Lua starts with the first chip or component that has its class there, `Wiremod.startFor()`: without one of them nothing needs it. The browser remembers it
  (`e2nodes.e2`), blueprints do not know about it and can be exchanged between both: variables are saved as those of E2 here.

- **On the editor page** each page has its own switch, as a circuit and a code are different things to check. `createSwitchedRunner()` takes what the switch says at the next start and loads
  `js/wiremod/` and the circuit around the chip only then. A change frees the memory of Lua and starts again what was running (`restartChip()`). "Variables" shows
  `readAllVariables()` four times in a second, tokens and AST are only those of our compiler. The chip does not keep its warnings, so the code is compiled once more for them:
  "Compiled in" is the time of that.

## Ports and Values

- **Ports and wires are those of the world.** `wirelib.lua` of Wiremod is loaded as it is, then `realm.usePorts()` puts functions of `js/glua/game/lua/wire.js` over those that make and trigger
  ports. `compare_e2.mjs` leaves them as they are (`usesPorts: false`).
- **An array or a table on a wire is the same one for all Lua chips**, as in the game. JavaScript sees a copy, made when it is triggered.
- **While the class makes its entity ready** it sets empty ports. `LuaChip.isStarting` ignores that, or the wires would be gone.
- **Bytes that are no UTF-8** (`toChar(200)`) are single letters in our E2 and special characters in texts that come from Lua, see `byte_text.js`. Between Lua chips nothing is lost.
- **Functions that our world does not have** stop a chip with an error that names them, see `unsupported()` in `boot.js`. Some original functions fail in the game too, such as
  `distance2()` of `vector4`: they stay as they are.
- **Props, seats and holograms** are made by `ents.Create()` of `js/glua/game/lua/entities.js` in `js/world/spawned.js`, the same place that our E2 uses. Classes that are neither
  these nor in Lua are an error that names them. Props go with their chip, because nobody can undo them here: in the game they stay. Switching the mode removes all.
  Holograms of Wiremod exist only on the server, as the client would only draw them; for those of Starfall see [starfall.md](starfall.md).
- **Old messages (`umsg`)** go to the client inside of a message of `net`, see `GAME` in `boot.js`. JavaScript can take one before (`onMessage`), as it does for `remoteUpload()`.
- **Files of chips** are loaded when the client is asked for them (`onServerMessage()`), because Lua does not wait.

- **Keys** reach chips as in the game: the client tells its binds at the start, and then `PlayerButtonDown` becomes `PlayerBindDown` in `wireshared.lua`. Chips get their names out of the
  constants `KEY_...`, and `keyPressed()` reads `player.keystate`, which our `GAMEMODE` keeps.
- **Wires of a blueprint** are not checked when its chips start: a chip that comes later does not have the ports of its include files yet.

## Components

- **The entity stays that of `js/entities/`** with its card, its windows and its settings. Its class there extends `withOriginalClass()`, and while Wiremod runs `entity.original` is its
  `LuaPart`, `null`: it does the work itself. `Wiremod` gives one to the classes of `SCREEN_CLASSES` and `PART_CLASSES` when Lua has started and when one is added, and takes it away in `close()`.
  In `onOriginal()` an entity sends its settings (`ENT:Setup()`) and what it has, or goes on without Lua.
- **Its ports are those of its class in Lua:** whatever `CreateInputs()`, `AdjustOutputs()` and the like ask for, so after `npm run fetch-wire` with a newer Wiremod it has the ports of it without a
  change here. `adjustPorts()` keeps those of the class in JavaScript for later, and the card is only made anew if others are there. So `onOriginal()` must not rely on a port,
  and a class that changes its own ports calls `changePorts()`. Ports that are gone lose their wires, `customPorts` stay. In the other mode a wire to a port that only Lua has stays in the circuit, but nobody
  sees it. Names have to begin with a capital letter, as everywhere. Settings that a newer version adds are not there: the form of the inspector is ours.
- **Everything else**, which is hydraulics and gates, is JavaScript in both modes. Its ports are ours too, as new ones would do nothing without the code for them. A new one needs its file in `WIREMOD_FILES`,
  its class in `PART_CLASSES` and `withOriginalClass()`. If its file is not there, because it was fetched before, it stays JavaScript (`hasClass()`).

## Constant Values, Buttons, Indicators and Radios

- **Outputs of a Constant Value** only have numbers in the game, `"1"`, `"2"`. The names that the user gives them stay on the card, in wires and in blueprints, and scripts see the numbers, in both modes:
  `getOwnOutputName()` and `getGameOutputName()` of `gmod_wire_value.js` translate for `toPortName()` and `toGameName()` of `wirelib.js`. Whatever gives names of ports to scripts or takes them
  has to go through those two. The E2 of this project also takes the names of the card, the original does not.
- **A button** is used by the player (`ENT:Use()`, so chips hear of it too), and the mouse holds it instead of the key: `Think()` in `lua_part.js` asks `isHeld`. As in the game a short click lasts up to 0.2 seconds,
  because a button that is off thinks that seldom. `Switch()` tells JavaScript its state.
- **Two radios** tell JavaScript their partner in `RadioLink()`. The original sends only the values of the second one when two are linked, the first one sends when its inputs change, and a radio that gets a
  new partner leaves the old one believing that it is still linked. Both stay. Our own radio does neither.

## Hard Drives, Plugs and Sockets

- **The cells of a DHDD stay in JavaScript**, where the windows, the map on the card and blueprints have them. `ENT.Memory` in Lua is an empty table that asks for each cell (`share_cells()` in `lua_part.js`).
  When the input `Data` or `Clear` puts another table there, JavaScript takes its cells and the old table comes back. So a chip that changes its array later does not change the DHDD, as it would in the
  game, and only numbers are kept. All cells go through the output `Memory` only if it is wired.
- **The page says which plug is in which socket**, by the cards, keys and connectors: the class in Lua does not look for plugs that are near. `takePlug()` of `gmod_wire_socket.js` lets its `Think()` take
  this one, and then the original does the rest. It makes a weld, which the E2 of this project does not. `losePlug()` breaks the weld, as a hand does, and a chip can break it too: then `onWeldBroken()` frees the plug on the page.
  Their places in the world are those of their cards.
- **Cables and cords** are wires for the original too. Cells go through them in `WriteCell()` of `lua_part.js`, which asks `getFarSocket()` and `getCordPlug()`.

## Keyboards

- **The class in Lua looks in each tick which keys the player holds** (`player.keystate`). JavaScript still has the picture with its held keys, decides with the first key down whether it is the leave key, and who captures
  the keys of the page. `PlayerAttach()` and `PlayerDetach()` tell it who uses the keyboard, so a `Kick` also ends the capture.
- **Layout and leave key** are settings of the player in the game (`wire_keyboard_layout`, `wire_keyboard_leavekey`) and of the keyboard here. `GetInfo()` of a player gives those of the keyboard in use.
- **Keys of other layouts:** numbers of keys are those of an American keyboard here, in the game they follow the layout of Windows. So `Think()` gets the key that types the same in `remap.lua`
  (`getHeldValues()`). What the original has no character for types nothing, such as the key beside the left Shift. The test lists all keys that differ from our layouts.
- As in the game, `Kick` works after 0.1 seconds, and a key that is down for less than a tick is not seen.

## Data Transferers and Satellite Dishes

- **The page says what a beam hits:** `getBeam()` of `gmod_wire_data_transferer.js` in both modes, as the beam lies flat on the canvas and nothing but these two can stop it. While `Think()` runs, `util.TraceLine()` in
  `lua_part.js` gives its answer once. Then the original sends the values, and chooses the color.
- **The link of a dish** is its `transmitterId`. Undo writes it directly, so Lua takes it over with each beam that hits the dish.

## CD Drives

- **The data of a disc stays in JavaScript**, as its windows show and change it: `DiskMemory` in Lua only asks for it (`share_memory()` in `lua_part.js`) and remembers sectors until the disc changes.
- **A CD Lock** takes and releases the disc in Lua. JavaScript learns it from the output `DiskEntity` and carries the disc, because nothing moves here. Who pulls a disc out breaks the weld, as a hand does in the game.
- **A CD Ray only sees what is under it in a tick.** Ours also does a job for a sector that has passed it since the last tick, the original does not: on the outer tracks a sector is narrower than the way of the disc
  in a tick, so the original misses some and waits for the next turn. That is how it works, and it stays.
- **The speed of a disc has to be the same in both modes:** the gear gets its inertia from `getTurnedInertia()`. When it was lighter, a disc of 500 degrees per second had a turn of exactly 48 ticks, the ray saw the same places in every turn, and
  a sector between them took up to 14 turns.
- **A disc turns a bit unevenly** (`UnevenFriction` in `js/libs/cd/drive_physics.js`), as in the game. The last sector of a track only has what is left of the turn: on track 11 it is 0.6 degrees wide, the disc turns by 7.4 in
  a tick. The original ray needs about 8 seconds for it, in the game too, but with a perfectly even disc it took two minutes.

## Screens

- **`luaScreen`** is the `original` of a screen (`ScreenEntity`, `EgpEntity`), and `onLuaScreen()` its `onOriginal()`. Its own values are not used then.
- **All of the original runs:** the class on the server keeps the objects, messages bring them to the class on the client, and its `ENT:Draw()` draws them. `host.draw_plane()` in
  `js/glua/game/lua/client.js` puts the plane of the screen over the picture. `KINDS` in `lua_screen.js` says for each class how big its picture is and when it is drawn again, which only happens if somebody sees it.
- **Messages have the limits of the game:** 10000 bytes in a second (`wire_egp_max_bytes_per_sec`), what is more waits in a queue that goes on once in a second. The E2 of this project has
  no such limit.
- **The cursor:** `EGP:EGPCursor()` gets a player who looks at the place under the pointer. Places come back with a tiny error of rounding, as in the game.
- **A screen has no model here**, so Wiremod gets the one of a plate for it. `3DTracker` objects are where the player would see them from his place in the world.
- **Another screen as a material:** the original takes its whole render target, where the picture has only a quarter of the place, without a background. The E2 of this project draws
  the picture over the whole object.
- **Materials** are only those that `js/glua/render/materials.js` can paint, others are white.
- **A Digital Screen** has its memory in Lua: `readCell()` and `writeCell()` of the entity go there, what was in it before the switch is copied. Its size can be changed by a chip, so the
  entity asks Lua for it. The original does its work in a small part
  of the time of a frame, and the last pixels come first. So it is drawn in every frame (`drawWiremodScreens()`), and `SLOWNESS` in `lua_screen.js` makes this part longer, as our Lua is slower than
  that of the game: with less the queue of pixels grows faster than it is drawn, and the picture has holes. How much data comes in a second stays as it is. After the rows of a new size the
  original forgets to go on: pixels that came meanwhile wait for the next write into the screen.
- **A Console Screen** loses what was written before the client has asked for its cells, and the server does not send again what stays the same: the last cells of the answer are those that
  clear the screen. This is how the original works, so a chip that writes only in its first execution may leave an empty screen in this mode.
- **An EGP HUD** shows on its card what `HUDPaint` draws, all HUDs of the player together, as big as the window of the browser (`getScreenSize`). Whoever had it keeps it when Lua starts. `WireLib.SendMarks()` does
  nothing. Objects that follow the cursor have no place on a HUD.

## Tests

- `tests/unit/wiremod_chips.test.mjs` runs chips in circuits, also with both modes in turn. `wiremod_egp.test.mjs` and `wiremod_screens.test.mjs` do it with screens, `wiremod_ports.test.mjs` with
  screens whose files it has changed (`changeScripts`), as if there was a newer Wiremod, and `wiremod_cd.test.mjs` with CD parts and the firmware of a whole drive. `wiremod_parts.test.mjs` runs the same tests for the other components in both modes, and `wiremod_plugs.test.mjs` for DHDDs, plugs and sockets, `wiremod_keyboard.test.mjs` for keyboards, and `wiremod_beams.test.mjs` for Data Transferers and dishes. Without `external/wiremod/` they are skipped.
- `node scripts/compare_e2.mjs` runs the E2 tests and examples in both and lists the differences, see [build_and_tests.md](build_and_tests.md).
- `node scripts/boot_circuit.mjs <circuit> <seconds> --lua` runs a circuit with a computer, prints what its screen shows, and says how long a tick takes.
