# The Canvas of the Nodes Page

How the canvas and its cards work. Plugs, cables and boards are in [boards_and_cables.md](boards_and_cables.md). The rules that most tasks need are in [AGENTS.md](../AGENTS.md).

- **What the nodes page shows** is in `ViewSettings` (`js/ui/nodes/page/view_settings.js`) and in the state of the chat
  (`chat_window.js`), both in localStorage. The styles get it as `data-...` of the body. The library lies on the canvas, so
  nothing there moves when it slides out: ask `Viewport` or `view.getViewportWorldRect()` for what can be seen, not the size
  of the canvas. What the user can do with nodes is in `edits` of `nodes_page.js`, for the keys and for the menus. The inspector
  is as wide as the user has pulled it, at least `--inspector-min-width`: something new in it has to fit there with all sizes of the text.
- **Saved drives and discs** (`SavedLibrary` in `js/ui/nodes/cd/saved_library.js`) are in IndexedDB: drives, blank types of discs ("My
  templates") and discs with their data ("My discs"). A saved disc is a copy: chips that write on a disc of the canvas never change it,
  only "Save to My Discs" does, after a question if there is one with this name. The disc window lists blank discs and those with data
  in two tabs. The lists are read when the page starts, the data of a disc only when it is picked. The buttons beside "My discs" and "My
  templates" download all of them as one `.zip`, in the format that the user picks, and the ones before them load such a file or several
  others (`disc_archive.js`), as "Load from File" does if there is more than one disc in what the user has picked. Discs with data go
  into "My discs" and empty ones into "My templates", so both can be in one file. That replaces nothing, another disc with a taken name
  gets a new one and the same disc is left out. The drive window does the same with all drives in one `.json` (`drive_file.js`):
  `normalizeDrive()` takes only known parts and settings from a file, so a new setting of a part has to be added there. The pencil of a saved
  one gives it another name (`askRename()`), a disc keeps its data, and a taken name is refused. A disc on the canvas is lost with the
  page unless it is saved there, in a file or in a blueprint.
- **Blueprints, pastes and undo with many nodes** cover the page with the `BusyWindow` (`showBusy()`, `insertNodes()` in `nodes_page.js`), see
  [ui.md](ui.md). `importBlueprint()` waits for its `onProgress` after each entity, so that the page is drawn meanwhile. The clock stands still.
- **Saved circuits and parts** (`js/ui/nodes/blueprints/`, window "Blueprints") are blueprints in IndexedDB, as the zipped files that they also
  are when they are downloaded. Both can be opened, which replaces the circuit, or inserted, which adds to it as one step for undo
  (`toCopy()`); a part is only meant for the second one. What is saved is a copy, circuits that were made of it do not change with it.
  "Save as part" in the menu of nodes takes what is selected, wires to anything else are left out. Of several blueprints in one `.zip` each
  goes into the list that its folder is called after (`circuits/`, `parts/`), and nothing that is saved gets replaced.
- **Folders are only a part of the name** ("Power/Boost"), of circuits and of parts: there is nothing else to keep, and another name moves
  one. Names that somebody has typed or that come from files go through `cleanFolderPath()`, and `drawFolderTree()` draws the lists
  (`js/ui/common/folder_tree.js`, the files of the E2 editor use it too). The window "Blueprints" has all folders open at first, the library
  none (`openFolders` of its settings), and a search and the palette show lists with the folders as titles. The `.zip` has the same folders,
  also that of a single one (the button beside it in the window), so what is in it comes back into the folder that it was in.
- **Saved parts are in the lists of components too** (group "My parts" of the library and of the palette, `describePart()`), with `part:` and
  their name as the id. They are clicked or dragged onto the canvas like any component, `addComponent()` gives them to `insertPart()`.
  One with boards goes to the nearest free place, as a paste does, and the canvas gets smaller if there is no room for all of it (`showNew()`).
- **Parts of the site** (`samples/parts/`, `site_parts.js`) have a group of their own below them, one for each folder in there: a new one needs a
  title in `COMPONENT_GROUPS`. The folders in it are drawn as those of the user, but they are never the same ones, whatever a saved part is
  called. Those of `alx_pc/` are copies of the dupes in `original_sources/alxos_dupes/alx_pc/` in the same folders, without discs, EEPROM
  and ZGPU: the same chips, ports and wires, empty memories (only the flash drive is formatted), and cords instead of plugs on a
  rope. Their chips are links to files, so `listParts()` in `scripts/manifests.mjs` leaves a folder out
  as long as `samples/expression2/` has no folder of the same name, that is before `npm run fetch`. `full_pc.json` is a circuit of its own with
  the usual parts of the computer: no codes, empty memories, no disc, and a message of the day that says how to install ALX OS. It has
  a scene with what somebody needs to use the computer, and opens in it. The devices of `standalone/` are the same: a scene with the screen,
  a message with a command to try, everything else by the chat. A file with a `camera` is a whole circuit, so it is in the tab "Circuits" too.
  `standalone/starfall/` has the one with a Starfall chip: its codes are in the blueprint, as they are in the dupe, and `listParts()` leaves it out
  without the files of `npm run fetch-sf`. `examples/` beside it has these devices with something to load, for the links of `home.html`: a Constant Value with the address goes
  through a gate "Repeat", which `Closed` of the message opens, to `LongURL` of the chip. The BMP Reader of Starfall only listens to the chat, so in
  `examples/starfall/` a small main file around it has this input. They are only in "Circuits", not in the library
  (`SiteParts.getComponents()`). If a board of a part gets another size, change it there too.
  As after the assembler of the original, the user puts the disc of ALX OS in and chooses the CD drive in the BIOS (DEL). To change or add one, save it as a part with "Only links to the code" into a file and put that
  there.
- **A link opens a whole circuit** (`blueprint_link.js`, `openLink()`): `nodes.html#blueprint=alx_pc/full_pc` one of the site,
  `nodes.html#saved=My Folder/My PC` one of "Circuits", only in the browser that has it. Only what is in these lists can be opened so, never another
  address. It asks before it replaces a circuit. The page keeps the link of the circuit on the canvas in its address (`setCurrent()`, `onLink`): after
  opening, saving and renaming, so a reload opens it as it was saved, and nothing for a circuit from a file. It is `#` and not `?`, as a change of
  `?` loads the page again and the circuit would be lost without a question.
- **The window "Blueprints" lists them too,** below what the user has saved and without buttons, as nobody can rename or delete them
  (`drawSiteBlueprints()`). A file with a `camera` is a whole circuit (`isCircuit` in the manifest) and is in the tab "Circuits", all others are
  parts. The library has both. After "Open" the circuit belongs to nobody yet, so "Save" makes a new one of the user.
- **The boards of ALX PC fit together, and into `nodes/alx_pc_boards.json`,** which has the same ones. Cards for slots are 404 high and up to 2000
  wide with their plug at 46 from the top, as the slots of the motherboard are 440 apart; USB devices are up to 314 high for the 330 between
  the sockets at the front. If a part has to be bigger, the motherboard or the front and that circuit have to change with it.
  `tests/unit/site_parts.test.mjs` checks this.
- **Chips can be saved without their code** ("Only links to the code", `js/circuit/code_links.js`): then a record only has `codeFile`, and
  the chip gets the newest code of that file and no variables. A chip keeps its code if it has no file or another code than its file
  (`isEdited`), and in a downloaded file also if the site does not have this file, or the user has changed it: nobody else has that one.
  `importBlueprint()` knows nothing of links, so whatever reads a blueprint calls `loadLinkedCodes()` before.
- **AdvDupe2 files of the game open as circuits** ("From File" of the window "Blueprints", also as JSON): `readDupeCircuit()`
  (`js/circuit/dupe/dupe_circuit.js`) makes a usual blueprint of any dupe, and `dupe_modal.js` asks before what the user wants of it. Everything
  after that is the same as with other blueprints. `READERS` in `dupe_records.js` has one function for each class that works here, a new
  component of the game needs one there. All other classes, gates that do not exist here and chips without a code become a `foreign_entity`: a
  card with the class and the name, whose ports are those that have wires in the dupe, with the types of their other ends. It does nothing, but
  `className` is that of the game, so E2 sees it. The inspector (`game_panel.js`) sets its outputs (`setOutputText()`) and shows everything that the dupe
  says of it (`config.fields`, texts of `listFields()`). Props without wires are left out unless the user wants them. Bytes
  that are no text only say their size, and long texts have a button that opens the window of long port values. Not imported: ropes that are no cables, welds and
  variables of chips (the game does not save their types, so these start as after an upload, `isFresh` of a record).
- **Cables of a dupe** (`findCables()` of `dupe_cables.js`): a rope between two plugs whose wires to each other all go to ports of the same name is a cable here,
  and these wires are not in the blueprint. If the player has wired only some of the ports, the cable still connects all of them. The type of a connector is what
  its model and its color say (`CONNECTOR_TYPES`). What is connected has one type, and a painted end counts more than one without a color. `wires` of
  `readDupeCircuit()` has all of them as they are in the file, for the export.
- **Notes in the file** (`dupe_notes.js`): an export writes into `EntityMods.E2Nodes` of every entity with a card what the game has no place for: its place on the canvas, name,
  view, scene, rope, cord, names of outputs, the message of the day, and in the first one the boards, labels and panels. The game does nothing with a modifier that it does not know, but
  AdvDupe2 keeps it when a player saves the build again, so the import shows the circuit as it was. What the game says counts more: wires, codes, settings and
  plugs come from there. A plug that is in another socket now goes to that one (`forgetOldSockets()`), a copy that was made in the game loses its place, and
  only cards without a place are arranged: `arrange` is a list of their ids then. An export without a change writes no notes.
- **Where an entity stood in the game** is `gamePlace` of its node (position and angles). Nothing moves there and E2 does not see it: the 3D world is
  still the canvas from above. The inspector shows it, and the layout of the cards needs it.
- **CD drives of a dupe** (`dupe_drives.js`) are only parts that are welded together. What is fixed to a CD Lock becomes the contraption CD Drive
  if `DriveLayout.findProblem()` says that it could read a disc, otherwise all of them stay single cards. Only props of models with a known size are
  taken as its frame. Places come from the dupe, ends of hydraulics from its constraints.
- **On the plate of an export everything is welded to one thing**, which says nothing. Without notes a group there is what is wired or plugged together, as a board
  with the cards in its slots, and cables go from one group to the next (`CIRCUIT_BASE` in `graph_layout.js`).
- **Cards of a dupe place themselves:** if there are no notes, it says nothing of a canvas, so `arrange: true` of a blueprint lets the page do that after it has drawn them
  (`arrangeCards()` with `layoutGraph()`, then `placeDocked()` puts the ends of cables exactly into their sockets), a circuit that the canvas exports does not have it any more. What stands together in the game makes a group
  (`place_groups.js`), in which the cards go from left to right along the wires, and the groups stand to each other as in the game. What lies on what
  (`dupe_bases.js`, by welds and parents, `id` and `base` of `gamePlace`) is more important than what is near: at least three cards on the same thing are a
  group of their own, and one or two only go to the nearest group together. On something as big as a room only the places count. What lies on another card and only
  gets something, such as indicators on a socket, stands below that card. The build is seen from above, or
  from the side if the build is higher than wide. Groups are pushed apart until none is on
  another one, and then pulled together again as far as there is room. Small builds are only one group.
- **The circuit keeps its AdvDupe2 file** (`world.dupeFile`, `dupe_file.js`), also in saved blueprints (`dupe`, base64; a switch of the window "Save" leaves it out).
  The orange button in the toolbar (`js/ui/common/dupe_button.js`, both pages) shows it, exports it and forgets it. A circuit has one file at most: what is
  inserted brings its own only if there is none. `gamePlace.file` says which file a card comes from, `gamePlace.id` which entity it was there.
- **The way back into the game** (`listDupeChanges()` of `js/circuit/dupe/dupe_export.js`, window `export_circuit_modal.js`) starts with this file, reads it again as at the
  import and writes only what is different now, so everything that nobody knows here stays: welds, places, props, foreign settings. Without a change the bytes are the same.
  Changes are in groups that the user can switch off; memories are off at first, as they change while the circuit runs. `dupe_writers.js` is the other way
  round of `dupe_records.js`: a new setting needs a line in both. An import followed by an export has to be empty, whatever the chips do.
- **What is new lies on a plate beside the build** (`dupe_plate.js`), in the order of the canvas and welded to the plate, with the models of `dupe_models.js`.
  Bigger cards push smaller ones aside there until nothing touches. Screens and keyboards are only frozen, so that a player can put them somewhere else. New plugs stand in
  their sockets, cables are wires between their plugs with a rope from the back of one plug to the other one (`getCablePlace()`), and these wires
  have the width 0, as only the rope is there to look at. A copy of a card from the file is a copy of the entity there, so this works for unknown ones too;
  without the file they cannot be exported. A circuit without
  a file is all new: "AdvDupe2" of the window "Save". The window begins with an orange warning: the export is experimental, and what is new is flat (2D).
  Many new nodes are only their kinds and numbers in it.
- **"Hide wires"** gives all wires in the file the width 0, also those that it had before. Only the ropes of cables can be seen then.
- **The scene has a plate of its own there** (switch "Export with the scene", on at first): what is new and in the scene moves to it instead of the plate of the circuit. It
  stands like a wall at the far edge of that one, above everything on it, so nothing is hidden, and looks as the scene does on the page (`WALL_ANGLES`). CD drives stand in front of
  it as they do on the other plate. Things keep the places that the user gave them (`SHIFT.maxOnWall`). What the file has already stays where it is, and labels and
  panels are only in the notes: the game has nothing like them.
- **A new CD drive is built as in the game** (`DriveBuilder` of `dupe_drive_builder.js`, the other way round of `dupe_drives.js`), like the drives of ALX PC: the props are welded
  to one of them and that one to the plate, the gear turns on an `Axis` at the nearest prop, around the middle of its model (0.157 units beside its origin, or the disc wobbles), the CD Lock is welded to the gear exactly above it, and a `WireHydraulic` pulls each CD Ray, which
  collides with nothing. Hydraulics, the Constant Value and gates hang in a row on a side of the frame. `MaxPos`, `LocalPos` and `HomeLength` do not exist in the
  game: the Constant Value of the drive gets their values, and `negate` of a hydraulic becomes a gate. Props of a custom size are not saved at all, the game only has
  the standard ones, and the window says so. A disc in the drive begins a bit above
  the CD Lock, which takes it by itself: after a paste the game lets everything go at once, and two things in the same place throw each other away. A drive with parts of the file is not built again: new parts only stand on the plate.
- **The game is different here:** outputs of a Constant Value have only numbers there (`Value1` in old dupes), whatever their names are here. Scripts see these numbers here too, see [original_e2.md](original_e2.md). `Memory` of a DHDD is an array and
  the one of screens a number, here as in the game: chips get the output `Wirelink` of the entity. A hydraulic needs its own index as `MyId`. `Frozen` in a file means
  "may move after the paste", so only what turns or comes off has it.
- **Colors of wires and cables** (`js/wire/wire_colors.js`) go into the file only for wires that are new or go somewhere else now, all others keep theirs.
- **An inserted blueprint may not touch what is there:** ids are the same in all circuits, so `importBlueprint()` only connects wires and plugs
  of what it has made itself, except with `keepNumbers`.
- **A blueprint remembers what could be seen** (`camera.seen`, a box on the canvas) and not only the transform of it, which shows another place
  on a page of another size. `Viewport.showSaved()` shows the same box again, and on a phone all cards that were in it. Without `seen` the
  whole circuit is shown.
- **There is one format of blueprints**, that of `exportBlueprint()`: `readBlueprint()` knows no other one. If it changes, change the files
  in `nodes/` and `samples/parts/` with it.
- **Colors of cards** work as the Color tool of the game, whoever paints last wins. `color` of the node ("" or "#rrggbb") is what the user has
  chosen in the inspector (`node_color_field.js`), and `updateNode()` paints the entity with it too, so `getColor()` of E2 sees it. `setColor()`
  works with every entity, as in the game. A card (`getCardColor()`, read after each tick) has the color of its entity, or if that is white the one
  of the node, or else the one of its group. An upload makes a chip white, as in the game, and an error red. What E2 has given is `color` of the
  record in blueprints. The map, lists, windows and the inspector only show what the user has chosen (`getChosenColor()`). For entities whose color
  says something (`static hasOwnColor`: Indicator, Data Transferer) the choice of the user changes only the card. AdvDupe2 files neither give nor
  get these colors.
- **The message of the day** (`js/contraptions/motd.js`) is a node that only the page knows (`isInWorld = false`), and there is only one
  (`isSingle`, `world.getSingle()`): `spawnEntity()` throws for a second one, `importBlueprint()` skips it with a line in its errors.
  `motd_windows.js` shows it when a circuit was opened, not when it was inserted, unless `hidden_messages.js` has the hash of its title and text
  in `localStorage`: another text is shown again. Visitors are greeted before it, never at the same time. Its output `Closed` is 0 until the
  window is closed and 1 after that, for circuits that have to wait, as the questions of `httpRequest()` would be hidden otherwise. It is 0 for a tick also if
  nothing is shown (`world.isMessageOpen()`, the page gives it), so there always is a change. In an AdvDupe2 file it is a Constant Value (`dupe_motd.js`): output 1
  is `Closed` and always 1, so whatever waits for it starts at once, output 2 is the text without formatting, which the game shows to whoever looks at it. The
  message as it was written is in its note, so the import makes the node of it again. The text can be of anybody: `parseMarkup()` makes a tree of a few known elements, which get
  their texts as texts, never through `innerHTML`. The buttons of its editor (`markup_buttons.js`)
  change the text through `editMarkup()`, and Ctrl+Z undoes that. Links go only to http(s), and `guardLinks()` asks before one is opened.
- **Undo on the canvas** (`js/ui/nodes/circuit_history.js`) knows cards, their views and colors, nodes, wires, plugs, cables, discs,
  which gate a gate is, where a beam goes, what a dish or a Starfall screen is linked to, the sides and types of connectors, the sides of lasers and dishes, and boards, not other
  settings or code. A new way for the user to change them has to go through `history.track()`, `begin()` or `addCreated()`.
  Removed entities come back under their old numbers (`keepNumbers` of `importBlueprint()`), or older steps, wires
  and `entity(N)` would not find them.
- **The browser asks before the page is left** if the user has changed the circuit since it was opened or saved (`js/ui/common/unsaved_changes.js`). Every step of the
  history counts, also undo, and every field of the inspector. What else changes settings, codes or memories has to call `unsaved.mark()`. What chips do
  does not count, or the page would ask after every start of a computer. A circuit saved into a file is saved too, a part is not the circuit.
- **Arrow keys move what is selected** (`KeyMove`, `startKeyMove()` of the view) by 10 pixels of the canvas, with Shift by 50 and with Ctrl by one. It is the same
  `CardDrag` as with the mouse, so what is on a board or in a socket comes along and ropes hold. All until the last arrow is let go is one
  step for undo and one drop: a plug near a socket goes into it then, and one that was not pulled out goes back. Nothing sticks to edges
  of boards, small steps would never lead away from there. Sliders, tabs and lists that have the focus keep the arrows.
  Whatever else moves things with arrows takes its step from `getArrowStep()`, as the window of a CD Drive does: Shift is fast, Ctrl is fine.
- **A new component** needs a line in `component_kinds.js`, with its group, icon and a few words for the palette.

## Fingers

- **A finger on the canvas is no mouse:** cards are everywhere below it, so one finger moves the canvas, a tap selects, and only what is
  selected can be dragged by its header (`_isOnlyForTap()`). Wires start at outputs as with the mouse. Two fingers always zoom:
  `CanvasZoom` gets them before anybody else and sends a `pointercancel` to whatever has the first one, so everything that listens to
  `pointerdown` on the canvas has to give up its work then and must not finish it. What is pressed on a card and may be big (screens, the
  keyboard) uses `createPressEvents()`, or every pinch would press it.
- **A finger that stays opens the menu** of the right mouse button (`attachContextMenu()`), made here and not by the browser, as those of
  an iPhone have no event for it. `view.findAt()` says what is below the mouse, `view.findNear()` also what is a bit beside a finger, as
  wires are thin. With `view.isSelecting` ("Select several") a tap adds a card or takes it out and a finger draws the frame, the rest of
  the cards does nothing then. After a finger has done something without a click, the click of the browser still comes: `dropClick()`.

## Drawing

- **The canvas is shown at whole pixels of the screen** (`showAtWholePixels()`), as Firefox moves each card and each layer of wires to
  whole pixels by itself, and they jumped against each other while the canvas moved. `area.transform` keeps the exact place, so never
  set the transform of the holder in another way. After several steps of a zoom Firefox draws all SVG once more, up to a pixel beside the
  old place: it does this to everything below an element whose scale has just changed, and none of the styles that were tried turns it off.
- **Cards off the screen are hidden** (`OffScreenCards`, class `is-off-screen`), which makes the canvas about twice as fast on phones. It is
  only `visibility`: sizes and places of cards and ports stay, so anything can still ask for them, but never use `display: none` there.
  Their values are not the newest ones, so take texts of ports from `_getPortText()`. The refresh after a tick (`_refreshValues()`)
  only does what can be seen, all others in turns, about once per second, and measures the wires only if a card has got other rows or
  another size. So whatever changes a card or the place of its ports in another way has to call `refreshReadouts()` or `redrawWires()`.

## Cards

- **The value of a port that was clicked stays on the page** (`PortPopups`) until the user closes it, or the entity or the port is
  gone, and several can be open. It follows its port but never leaves the part of the canvas that can be seen, and one that the user
  has moved keeps its place on the screen. Nothing may close such a `TextPopup` by itself, so it is no `Popup` of `common/popup.js`: those are menus, which close with the next click. Call
  `view.updatePortPopups()` after something has covered or uncovered a part of the canvas.
- **A Wire Button with a color and a text** is an extension (`extendButton()` in `js/entities/button_look.js`), and the inspector
  says so. The entity of Wiremod only asks for `getLook()`. Its element on the card stays and is painted again, so that the cap
  can move.
- **Every card opens in a window** (`js/ui/nodes/windows/device_windows.js`) from the menu, with "Show in" of the inspector or with a double
  click if that does nothing else. Cards with buttons in their headers have a small one for it too (`_renderWindowButton()`), which must not make
  them wider: saved circuits stand on boards that fit. In the minimal view it lies on the end of the title and is only there with the mouse on
  the card or if it is selected, drives and discs have room for it. Blueprints keep the windows that are open (`windows` of the camera,
  `save()` and `restore()`), and a smaller page scales them down. Several can be open at a time, so what somebody uses can be together. Of screens, buttons, keyboards and indicators only the picture is there
  (`getDeviceShape()` in `device_content.js` knows which), of the rest the whole card. They do not stop the page and are no
  `<dialog>`: an open one pauses the capture of the keyboard. A screen can fill the page too, then it leaves room for the bar of the
  capture; no window covers the keyboard of a touch screen. `view.showPictureIn()` lets the entity paint there instead of on its card,
  which says so meanwhile (`is-in-window`). `view.mirrorCard()` makes a second card with the same values (`CardMirrors`): the one on the
  canvas stays, its ports are the ends of wires. A long one is cut at 1.6 of its width and scrolled, but its picture is always whole
  (`getCardShape()`). A mirror has the view of its card, but "Used" instead of "Minimal", which would be only a title. A HUD that the player has
  (`hasBarePicture`) is only its picture in "Minimal", there too. An entity that paints by itself (`mount` of its preview) knows only one place, so that is
  the newest one, and the one before gets it back. A button that is pressed twice opens nothing, only the title of its card does. As in
  the game each click on an EGP is one of its own, there are no double clicks for scripts. So that two fast ones on a button do not open
  anything, the picture of an EGP keeps them if a chip reads its cursor or its output User has a wire (`isClickable()`): then only the
  title of the card and the menu open it.
- **The memory of a DHDD goes into files of the game** ("Save to File" of its window, `dhdd_files.js`). The window asks for the whole hard
  drive or only this bank, and says if the file system needs the other ones too (`describeBankLoss()`), then for the device: the hard drive or the
  flash drive of ALX PC with the data in it, or for one bank also a dupe with nothing but the DHDD. Which DHDDs belong together is
  known by the wires of the chip (`js/libs/alx_pc/hdd.js`), as for the window itself. The dupe is the one of the game in `samples/dupes/alx_pc/` (`hdd_dupe.js`): banks get their
  data in the order of the firmware, those that are not needed go out with their wires and welds, and the chips get the codes of today. A USB
  flash drive has the same chip and a dupe of its own with one bank, more of them are put next to it in the same row (`addBank()`). The chip has
  inputs for 4 banks, a drive with more can only be an image. "Load File" takes any dupe with DHDDs, also one of a whole PC, of which it takes
  the first hard drive.
- **The scene** (`js/ui/nodes/scene/`, button "Scene" or S) covers the canvas and shows only what the user has put there, as windows show it, as
  big as the page allows. The place is `scene` of the node (x, y and width, in pixels without scale), so blueprints, copies and undo have it
  without anything else, and `scene: true` in the camera of a blueprint opens the scene with it. A copy goes into the scene only if that is
  empty (`insertNodes()`), or it would lie on the original. While the scene is shown the cards wait as those off the screen do
  (`view.isSceneShown`), windows are put away, and of the keys of the canvas only undo and redo work. Things are moved only with "Arrange" on,
  otherwise the mouse belongs to them. There (`scene_arranger.js`) they are selected as on the canvas, with Ctrl several of them by clicks and
  frames (`attachSelectionFrame()` of the canvas; a panel has to be in the frame completely, so one can begin on it), the arrow keys move them, Ctrl+A takes all, and Delete only takes them out of the scene, not out of the circuit. The selection of the canvas is another one.
  Touch screens have two buttons for that while the scene is arranged: a mode in which taps and frames only select and what is selected can be
  moved (`arranger.isSelecting`), and "Remove", as × removes only one thing.
  The right mouse button and a long press open a menu there (`scene_menu.js`), with and without "Arrange": for a thing or all that is selected,
  and for a free place. It also finds labels and panels, through which the mouse goes otherwise (`scene.findAt()`).
  A double click goes through the covers as a usual click on what is below (`press_through.js`), so nobody has to leave "Arrange" to try a button.
  In the scene somebody only uses things, so a card can have other buttons there (`getSceneActions()`): a CD drive has "Insert Disc"
  (`disc_picker.js`, discs of the circuit, saved, ready-made and blank ones) and "Eject" instead of "Configure". A disc that has a place in the
  scene is not shown there while it is in a drive.
  How small something can get there is in units (`MIN_WIDTH`), so the zoom does not matter. The wheel and two fingers zoom it (`scene_zoom.js`), a free place, the wheel button and two fingers move
  it, F shows all of it again. That is not saved. `changeZoom()` keeps the middle in units, so another size of the page does not lose it.
- **Labels and panels are only in the scene** (`world.labels` and `world.panels`, `js/circuit/scene_marks.js`, called marks together), nothing on
  the canvas knows about them. The list "Add" of the scene has both. Blueprints and undo keep them, copies of nodes do not have them. A label can
  have several lines and a side for them (`align`), and is as big as its text (`size`), so a pulled corner changes that; if one thing is selected, a new one gets its name and goes above it. A panel has a
  width, a height and a side for its title (`align`), lies below everything else, and a new one goes around what is selected. What lies on it goes along when it is moved
  (`withPanelContent()`): everything smaller that has its middle there at that moment, nobody saves that, other than for boards of the canvas.
  Delete removes only the panel, Shift+Delete also takes what lies on it out of the scene. The mouse goes through marks unless "Arrange" is on.
- **A circuit that is opened shows its place first, then its cards** (`openCircuit()`): `onCleared` of `importBlueprint()` puts the canvas where
  it will be, with a guess of the size (`toCopy()`), and a circuit with a scene shows that at once with "Opening the circuit..."
  (`scene.startLoading()`). Its things come all at once when the cards are there. What is inserted is also shown before it comes.
- **A CD Lock takes no disc within 2 seconds after it has lost one** (`waitTime`), as in the game. The disc lies on the holder at once, but
  `Locked` and `DiskEntity` stay empty until then, and the drive draws it faint, counts down over its whole picture (`lockWait`, `getCover()`) and has no "Insert Disc"; "Eject" cancels it. Do not attach it sooner: ALX OS
  forgets the files of the old disc only if `cd_newdisc` comes once without a disc.
- **The picture of a Wire Keyboard is the button that captures the keys.** Held keys are lit and the one to leave has a color of its own.
  Escape is lit too, although no output knows it: Wiremod has no value for it. While somebody types, the card shows all outputs
  (`isBusy` of `PortFilter`) and its width is fixed, so that it does not change with every key.
  All keys together are one path, the held ones another (`drawKeys()` in `js/entities/keyboard_picture.js`), so a keyboard is only a
  few elements. A key that a layout of `js/wire/keyboard_remap.js` gets has to be in the picture too, a test checks this.
- **A beam of a Data Transferer** starts where the entity stands, and that is the knob at the corner of its card
  (`static cardAnchor`): a laser that the mouse turns, or the picture of a dish, which looks to the beam that hits it
  (`js/ui/nodes/canvas/beam_knob.js`). It hits only what has `static receivesBeams` (Transferers and Satellite Dishes, a
  ball around their knobs) and goes through everything else, so that it does what the user sees. In the game it would stop
  there. `beamSide` of the node puts the knob at the right corner (`rightCardAnchor`, `view.setBeamSide()`), an extension that Wiremod does not
  have. The entity goes there too, so such a card has a fixed width.
- **A Satellite Dish receives for the Transferer that it is linked to** (`dish.transmitterId`), several dishes can do it
  for the same one, and its own beam goes through them. As in the game the link has nothing to do with the place: a card
  that is dropped beside a Transferer is linked and moves with it, but a linked one can stand anywhere.
