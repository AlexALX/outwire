# Project Layout

Where everything is. The rules that most tasks need are in [AGENTS.md](../AGENTS.md).

```
e2_js/
├── index.html            # Only leads to editor.html, for static hosts
├── editor.html           # E2 code editor page (editor UI, console, chat, files)
├── tests.html            # Test runner page: E2 tests, and unit tests with serve.js
├── nodes.html            # Node/circuit graph editor page
├── favicon.svg          # Icon of the pages, their logo from icons.js on a dark tile
├── preview.png          # Picture of links to the site in messengers, 1200 x 630
├── ver.txt               # Version of the project, changed by hand, shown in the window "About"
├── CHANGELOG.md          # What is new in each version, shown in the window "What's New"
├── LICENSE, licenses/    # CC BY-NC-SA 4.0 of the project; licenses/README.md lists parts of other authors
├── serve.js              # Local dev server: static files + manifests made for each request, runs unit tests
├── vite.config.js        # Build for a static host, see Build And Deploy
├── vite.config.e2.js     # Build of E2 as one file for other projects
├── docs/                 # What AGENTS.md points to, a file for each area, and use_in_projects.md for those who take E2 or the editor; images/ is for README.md
├── css/                  # base.css (colors, sizes, icons and the search field of everything), editor.css (hints
│   │                     # and buttons of all pages), window.css (frame, buttons and fields of all windows), dialogs.css (what is in
│   │                     # those of all pages), page.css (toolbar, panel at the left, menus,
│   │                     # tabs and status line of all pages, and .workspace, the frame of the editor page and of the tests),
│   │                     # editor_page.css (the rest of the editor page), nodes_page.css (the same around the canvas), nodes.css
│   │                     # (canvas, cards and inspector), windows.css (windows of the nodes page), tests.css (list and source
│   │                     # of the tests)
│   └── expression2/      # For E2 code, also for other projects, where the files have the same names: e2_editor.css (colors and the
│                         # editor) and its options e2_editor_completion.css and e2_editor_helper.css
├── js/                   # Folders are layers, from the bottom to the top; see Target Architecture
│   ├── index.js          # createE2(): E2 for other projects, nothing in js/ imports it
│   ├── editor.js         # The editor and the highlighter for other projects, nothing in js/ imports it
│   ├── editor_completion.js, editor_helper.js    # Its options for them: suggestions, and the window "E2 Helper"
│   ├── libs/             # Helpers that know neither the world nor E2: trace.js and transform.js
│   │   │                 # (geometry), advdupe2.js, advdupe1.js (the old Advanced Duplicator) and lzma.js (dupe files of the game), starfall_dupe.js (codes of
│   │   │                 # Starfall in them), memory_files.js
│   │   │                 # (files without a browser), cell_memory.js and memory_map_view.js (memory of
│   │   │                 # a DHDD and its picture), dhdd_dupe.js (a DHDD in a dupe), e2_dupe.js (E2 chips in a dupe), text_hash.js (is a text still the same?), base64.js,
│   │   │                 # text_markup.js (texts with a bit of formatting, safe for texts of others), markup_edit.js (puts its signs around a selection), hex_color.js ("#rrggbb"),
│   │   │                 # files.js (which types of files chips may read, write and play), text_diff.js (which lines and words have changed?), zip.js (zip files,
│   │   │                 # for codes and blueprints)
│   │   ├── lua/              # What Lua does in another way than JavaScript: tostring, tonumber,
│   │   │                     # string.format, patterns, %, strings of bytes (byte_text.js)
│   │   ├── cd/               # Discs and drives: layout, dupes, physics, drawing
│   │   └── alx_pc/           # What only ALX PC has, an addition to Wiremod: connector_types.js (SATA, HDMI...),
│   │                         # connectors.js (extends plugs and sockets with them), cables.js (what a rope
│   │                         # at a plug does), drives.js (ready-made CD drives and disc types),
│   │                         # disc.js (how the sectors are numbered), disc_layout.js (where the files are),
│   │                         # hdd.js and hdd_layout.js (hard drives of DHDDs), hdd_dupe.js (they in dupes), cells.js (bytes in cells)
│   ├── world/            # What the game does for its addons; world.js puts it together
│   │   ├── entities.js, players.js, constraints.js   # What is in the world and what holds it together
│   │   ├── clock.js, chat.js, convars.js             # Timers and ticks, chat, settings and commands
│   │   ├── vector.js, angle.js, tostring.js          # Vectors, angles, values as texts
│   │   ├── entity_methods.js, util_trace.js          # What E2 and gates ask entities, rangers
│   │   ├── server_info.js                            # Name of the map, of the server...
│   │   └── keys.js                                   # Names of keys
│   ├── wire/             # The common part of Wiremod
│   │   ├── wire_entity.js    # WireEntity: an entity with inputs and outputs, also its own wirelink
│   │   ├── wirelib.js        # Ports of an entity by their names in the game and what they are wired to
│   │   ├── types.js          # Types of values by names and ids, the empty value of a type, tables of E2
│   │   ├── fonts.js, glyph_boxes.js                  # Fonts of the screens, how small bold ones look in the game
│   │   ├── keyboard_remap.js                         # Layouts of the Wire Keyboard
│   │   ├── plug_models.js                            # Which models of plugs and sockets fit together
│   │   ├── wire_colors.js                            # Colors of wires by their types, and of connectors
│   │   ├── units.js                                  # Units of convertUnit()
│   │   ├── gates/            # What the gates of gmod_wire_gate do, the same files as lua/wire/gates/;
│   │   │                     # index.js describes the parts of a gate and finds gates by their names
│   │   ├── von.js            # vON: tables of Lua as texts, for vonEncode() and vonDecode()
│   │   └── egp/              # Objects of EGP and how they are drawn
│   ├── expression2/      # The E2 language, the same parts as entities/gmod_wire_expression2/ of the original
│   │   ├── base/             # From a code to a program
│   │   │   ├── tokenizer.js      # Lexer
│   │   │   ├── preprocessor.js   # # directives, @name/@persist headers, includes
│   │   │   ├── parser.js         # AST construction
│   │   │   ├── compiler.js       # AST -> functions
│   │   │   ├── function_tables.js    # All functions by signature, shared by the chips of a registry
│   │   │   └── program.js        # All of them in a row: code -> program (createProgram)
│   │   ├── core/             # E2 standard library: the same files as core/*.lua of the original
│   │   │   ├── init.js           # Central registration point (createCoreRegistry)
│   │   │   ├── vector.js, entity.js, array.js, table.js, string.js, ... (one per type/lib)
│   │   │   └── custom/           # core/custom/*.lua: prop.js, remoteupload.js, wiring.js
│   │   ├── chip/             # A running chip, init.lua of the original
│   │   │   ├── chip.js           # Upload, executions, errors, reset and removal (Chip, createChip)
│   │   │   ├── context.js        # What a running program works with, "self" of the libraries
│   │   │   ├── ports.js          # Inputs, outputs and cells
│   │   │   ├── quotas.js         # Quotas with their convars, the load of a chip
│   │   │   ├── places.js         # Where a chip has stopped, and which part of it has used up a quota
│   │   │   └── dupe.js           # Variables of a chip in a blueprint
│   │   └── e2tests.js        # Runs one E2 test, without an entity for it
│   ├── entities/         # Emulations of GMod wire entities (button, screens, plug, socket...); button_look.js adds
│   │                     # a color and a text to the button, which Wiremod does not have; keyboard_picture.js draws
│   │                     # the keys of a Wire Keyboard; foreign_entity.js: a card for what only the game has; press_events.js: what a mouse presses at once and a finger with a tap
│   ├── contraptions/     # Nodes without an entity of their own that are built of entities (CD Drive); motd.js: the message of the day
│   ├── circuit/          # What is on the canvas, without drawing it
│   │   ├── circuit_world.js      # Nodes, wires and entities of a circuit
│   │   ├── circuit_node.js       # A node and its properties
│   │   ├── circuit_access.js     # The circuit for E2 libraries
│   │   ├── boards.js             # Boards that cards stand on, and what stands on which one
│   │   ├── scene_marks.js        # Labels and panels, which are only in the scene
│   │   ├── blueprint.js, blueprint_file.js   # Circuits as JSON and as files
│   │   ├── code_links.js         # Blueprints whose chips only say which files they run
│   │   ├── dupe/                 # Dupes of the game as circuits, and circuits as dupes
│   │   │   ├── dupe_circuit.js, dupe_records.js   # Any dupe of the game as a blueprint, and what it says of each entity
│   │   │   ├── dupe_bases.js, dupe_drives.js, dupe_fields.js     # What lies on what in it, its CD drives, and what else is saved with an entity, only to read
│   │   │   ├── dupe_file.js, dupe_export.js          # The AdvDupe2 file that a circuit was made of, and the way back into it with the changes
│   │   │   ├── dupe_cables.js, dupe_notes.js    # Cables and types of connectors in it, and what only the canvas knows, which an export writes into it
│   │   │   ├── dupe_writers.js, dupe_models.js, dupe_plate.js    # Settings as fields of a dupe, models of new entities, and the plate that they lie on
│   │   │   └── dupe_drive_builder.js  # New CD drives as what they are in the game: their parts, welds, axis and hydraulics
│   │   ├── graph_layout.js, place_groups.js   # Places for cards that have none, along their wires and by their places in the game
│   │   └── disc_files.js, dhdd_files.js   # Dupes of the game and images with discs and with memories of DHDDs
│   ├── ui/               # Pages, editors and windows
│   │   ├── editor_page.js, nodes_page.js, tests_page.js   # One for each page, they put all together
│   │   ├── common/           # For more than one page: dialog.js (parts of all windows), ask_modal.js (windows with
│   │   │                     # one question), about_modal.js (what the page and the project are, with the links), welcome_modal.js (greets visitors), news_modal.js ("What's New"), local_note.js (says in windows that files are not uploaded), markup_view.js (texts with formatting, asks before their links are opened), icons.js, hints.js (hints instead of `title`), chat_panel.js, convar_console.js,
│   │   │                     # volume, bar and button of "Player Input", screen_keyboard.js (its keys for a touch screen),
│   │   │                     # keyboard_shortcuts.js,
│   │   │                     # console_log.js (lines of the console, at most
│   │   │                     # 5000), console_suggestions.js (names that go with what is typed),
│   │   │                     # busy_window.js (covers the page while something takes long),
│   │   │                     # input_history.js (what was sent before in the console and the chat: arrow keys and buttons),
│   │   │                     # scroll_to_end.js (for the chat and the console), news_marks.js (dots on tabs with something new), saved_settings.js (what a page shows,
│   │   │                     # in localStorage), view_menu.js (menu "View" that changes it), popup.js (menus and lists
│   │   │                     # that close with the next click), search.js (which names go with what is typed),
│   │   │                     # folder_tree.js (lists with folders, which are in the names),
│   │   │                     # save_file.js (gives a file to the user), follow_pointer.js (for everything that the mouse pulls),
│   │   │                     # pointers.js (what is a click, a tap or a finger), context_menu.js (right mouse button or a finger that
│   │   │                     # stays), action_menu.js (menu with lines that do something), copy_menu.js (menu with "Copy" for texts that cannot be selected),
│   │   │                     # side_pane.js (the part beside or below the main one, which the mouse can make bigger),
│   │   │                     # test_link.js (address of the editor page that opens an E2 test), blueprint_link.js (the same for a circuit of the site or a saved one on the nodes page), unsaved_changes.js (the question of the browser before the page is left), escape_html.js, warning_lines.js (warnings as lines that lead to
│   │   │                     # their places), passed_code.js (gives it a code of the
│   │   │                     # nodes page),
│   │   │                     # toolbar_overflow.js (menu "More" with what does not fit into a toolbar), dupe_button.js (the kept AdvDupe2 file there),
│   │   │                     # user_files_modal.js (window "Files and Sounds"), user_files_input.js (picked and dropped files, folders and zip
│   │   │                     # files as files with paths), user_file_preview.js (shows one of them),
│   │   │                     # web_request_modal.js (asks before a chip sends an HTTP request)
│   │   ├── editor/           # Editor of E2 code
│   │   │   ├── expression2/  # What it knows of the language, without a page: syntax_e2.js (highlight), keywords.js, e2_names.js (names of
│   │   │   │                 # the game for the highlighter, made by a script), code_context.js (what can be at the cursor, types of
│   │   │   │                 # variables), completion.js (what is suggested there), signatures.js (which function is called at the cursor),
│   │   │   │                 # e2_reference.js (what functions are for, reads e2_docs.js, made by a script), helper_search.js (what the
│   │   │   │                 # E2 Helper finds), include_files.js (files from #include for the highlighter, before a code is compiled),
│   │   │   │                 # compiler_messages.js (errors and warnings as texts, and where they are)
│   │   │   ├── field/        # The text field, for both pages and other projects: code_editor.js, code_layer.js (shows the colors, only
│   │   │   │                 # changed lines are made again), textarea_commands.js, include_link.js (opens the file of an #include from the
│   │   │   │                 # code), text_range.js (where letters of a line are on the screen)
│   │   │   ├── assist/       # Options of the text field: auto_completion.js puts completion_list.js (the list of suggestions),
│   │   │   │                 # argument_hint.js (arguments of the function at the cursor) and inserted_ends.js (brackets and spaces that
│   │   │   │                 # suggestions have written) together, e2_helper.js (window "E2 Helper")
│   │   │   ├── files/        # code_files.js (all E2 files, those of the user above those of the site), file_questions.js (where to save
│   │   │   │                 # one, may it go away), library_panel.js and file_list.js (the tree of them, for the editor page and the E2 window
│   │   │   │                 # of the nodes page), updates_modal.js (all with a newer original), export_files.js and export_files_modal.js
│   │   │   │                 # (window "Export"), import_files.js (.txt, .zip and AdvDupe2 files), kept_dupe.js, dupe_codes.js and
│   │   │   │                 # export_dupe_modal.js (the last AdvDupe2 file gets the changed codes back), foreign_files.js and pick_files_modal.js (codes of a
│   │   │   │                 # chip, a zip file or a dupe against those here)
│   │   │   ├── compare/      # compare_modal.js, compare_dialog.js and compare_view.js (window with the changes of a file)
│   │   │   ├── tabs/         # editor_tabs.js (the opened files), tab_store.js (remembers them, for each window), tab_view.js (shows
│   │   │   │                 # them above the code) and tab_scroll.js (more of them than there is room for)
│   │   │   └── page/         # What is around the editor of the editor page: page_frame.js puts it together,
│   │   │                     # view_settings.js, output_panel.js (console, chat and the other tabs), json_view.js (JSON with
│   │                     # colors, also if it is very long; copies it by itself, as the browser only copies what it
│   │                     # has drawn), syntax_json.js (these colors), status_line.js
│   │   ├── tests/            # Page of the tests: test_runner.js (all tests and their results, runs them), test_list.js,
│   │   │                     # filter_panel.js (search, sets and statuses), source_panel.js (the opened test), test_texts.js
│   │   │                     # (what is said about a result), syntax_js.js (highlights JavaScript, for the sources of unit tests),
│   │                     # status_line.js, view_settings.js
│   │   └── nodes/            # Graph editor: rete_adapter.js (the canvas with its cards, uses the folders),
│   │       │                 # circuit_history.js (undo and redo of what the user does on the canvas),
│   │       │                 # node_clipboard.js (copies nodes), saved_lists.js (what the lists of saved things have in common), color_field.js (colors to choose from in the inspector), node_color_field.js (the one for cards), device_save_modal.js (name and format of a file with a disc or a DHDD), device_tasks.js and
│   │       │                 # device_worker.js (they read and write these files in a worker),
│   │       │                 # component_kinds.js (groups, icons and colors of all components), beam_panel.js (side of a laser or a dish), button_panel.js
│   │       │                 # (look of a button in the inspector), game_panel.js (what an AdvDupe2 file says of an entity, there too), key_help.js (list of the keys there)
│   │       ├── blueprints/   # Saved circuits and parts: blueprint_windows.js puts it together, saved_blueprints.js (their lists),
│   │       │                 # list_modal.js (window "Blueprints"), save_modal.js (saves a circuit or a part, also to a file),
│   │       │                 # blueprint_archive.js (files with one or several of them), dupe_modal.js (window "Import AdvDupe2"), export_circuit_modal.js (window "Export AdvDupe2"), site_parts.js (parts and circuits of samples/parts/)
│   │       ├── page/         # What is around the canvas: page_frame.js puts it together, view_settings.js (what is shown,
│   │       │                 # in localStorage), nodes_view_menu.js, library_panel.js, palette.js, component_list.js (the
│   │       │                 # lists of both), node_menu.js (menu of nodes, wires, boards and the canvas), canvas_map.js,
│   │       │                 # canvas_tools.js (zoom, for a finger also undo, redo and "Select several"),
│   │       │                 # inspector_grip.js (the mouse changes the width of the inspector), selection_button.js (what is
│   │       │                 # selected on a narrow page: opens the inspector and the menu), status_line.js
│   │       ├── boards/       # board_layer.js (draws the boards), board_shapes.js (their colors and pictures),
│   │       │                 # board_traces.js (wires on a board as traces of a PCB), trace_router.js (their ways),
│   │       │                 # board_panel.js (a board in the inspector), board_docks.js (connectors at their
│   │       │                 # edges, boards in slots and what moves along)
│   │       ├── canvas/       # card_view.js (views of a card: full, used ports, minimal), arrange_cards.js (places for all cards of a dupe), card_readouts.js
│   │       │                 # (what a card shows, it only changes what is different), port_value.js (values as
│   │       │                 # texts), port_popups.js (values of ports that were clicked), canvas_drag.js (moves the canvas),
│   │       │                 # canvas_zoom.js (zooms it, also with two fingers), card_drag.js (moves cards with what goes along, and ropes hold them
│   │       │                 # back), key_move.js (the same with the arrow keys), selection_frame.js (selects several cards), off_screen_cards.js (hides cards that nobody can see),
│   │       │                 # whole_pixels.js (moves the canvas by whole pixels of the screen), beam_knob.js (beams of
│   │       │                 # Data Transferers and the lasers that turn them), beam_shapes.js (pictures of a
│   │       │                 # laser and a dish), plug_docks.js and dish_docks.js
│   │       │                 # (plugs at their sockets, Satellite Dishes at their Transferers), wire_hint.js
│   │       │                 # (says from where to where the wire or the cable under the cursor goes), viewport.js
│   │       │                 # (moves the canvas to a card or shows all of it), card_mirrors.js (cards and their pictures once more, in
│   │       │                 # windows and in the scene)
│   │       ├── cables/       # For ALX PC: connector_shapes.js (pictures of all connectors, also the usual ones),
│   │       │                 # connector_panel.js (choice of the type in the inspector), cable_layer.js (ropes
│   │       │                 # of cables and cords), cable_rope.js (how they hang and swing), cable_shapes.js (pictures
│   │       │                 # of them), cable_pull.js (pulls a cable out of a socket), cable_panel.js (rope of
│   │       │                 # a plug or a socket in the inspector: adds and removes it, color and length),
│   │       │                 # cable_hint.js (what the hint of a cable says)
│   │       ├── cd/           # Windows of discs and drives: cd_windows.js puts them together, cd_disc_modal.js
│   │       │                 # (disc window), disc_save_modal.js (its "Save to File"), disc_sector_modal.js
│   │       │                 # (HEX window), disc_loader.js (discs of the site), cd_drive_modal.js, cd_drive_editor.js and cd_drive_fields.js (drive
│   │       │                 # window), undo_history.js (its undo and redo), saved_library.js (drives, blank types and
│   │       │                 # discs that the user has saved), cd_library.js (how both windows list them, and their
│   │       │                 # tabs on a small screen), disc_entries.js (a disc in a list), disc_picker.js ("Insert Disc" in the scene), disc_archive.js (all saved discs or templates as one .zip,
│   │       │                 # and several files with discs at once), drive_file.js (the same for drives, as one .json)
│   │       ├── memory/       # HEX windows: memory_frame.js, memory_dump.js, memory_edit.js, edit_buffer.js
│   │       │                 # and memory_place.js (common part), dhdd_modal.js (window of a DHDD), hdd_dupe_files.js (what a dupe
│   │       │                 # of a hard drive is made of)
│   │       ├── scene/        # scene.js (only the devices that the user has put there, over the canvas), scene_layout.js (places in it, zoom), scene_zoom.js (wheel and fingers),
│   │       │                 # mark_content.js (labels and panels in it, and the window for them), press_through.js (a double click on a cover),
│   │       │                 # scene_arranger.js (moves and selects what is in it, by mouse and keys), scene_tools.js (its buttons in the toolbar and the list "Add"), scene_menu.js (menu of the right mouse button)
│   │       └── windows/      # e2_modal.js (code of a chip), chip_target.js (which file a chip gets from it), chip_files.js (the files that a chip has), gate_modal.js (window "Choose a Gate"), motd_windows.js (the message of the day: to read and to write it), markup_buttons.js (its buttons for the formatting), hidden_messages.js (which ones the user does not want to see again),
│   │                         # device_windows.js (screens, buttons and all other cards in windows), device_content.js (what
│   │                         # these and the scene show of an entity),
│   │                         # value_modal.js (the whole value of a
│   │                         # port), text_popup.js (a small window with a text to copy, for values of ports and warnings of a
│   │                         # chip), chat_window.js (the chat and the
│   │                         # console as a window or docked below the canvas), written_files.js and
│   │                         # written_file_modal.js (window "Save File" for files that chips write)
│   ├── platform/         # What E2 and the circuit need of the browser, only pages import it
│   │   ├── sound.js, files.js, http.js   # soundPlay(), fileWrite()/fileLoad(), httpRequest()
│   │   ├── user_files.js, file_store.js  # Files and sounds that the browser keeps for chips, and their database
│   │   ├── database.js                   # IndexedDB, shared by all opened pages
│   │   ├── code_store.js, cd_store.js, blueprint_store.js, dupe_store.js   # Saved E2 files, drives and discs, circuits and parts, the last AdvDupe2 file, each in a
│   │   │                                 # database of its own
│   │   └── keyboard.js                   # Keys of the player ("Player Input", Wire Keyboard)
│   └── vendor/           # Third-party libraries (do not modify unless required)
├── external/             # Content of other repositories as it is, from npm run fetch (git-ignored)
│   ├── sound/            # What soundPlay() of E2 plays: synth/, instruments/, generaluser-gs/
│   └── tests/            # E2 tests of Wiremod
├── e2files/              # Files of the user for local tests (git-ignored, not published), fileLoad() reads them if the browser has none of that name
├── samples/              # Ready-made content that the pages offer; every manifest.json is generated
│   ├── expression2/      # Sample E2 scripts (.txt with @name/@persist headers); paths in #include
│   │   │                 # are relative to this folder
│   │   └── alx_pc/       # Large subsystem examples: cpu/, gpu/, hdd/, cd/, spu/, remote/, shared/;
│   │                     # from npm run fetch
│   ├── discs/            # ALX PC discs with data: AdvDupe2 files of the game (binary, although
│   │                     # they are called .txt); from npm run fetch
│   ├── dupes/alx_pc/     # Dupes of the game that get the data of a hard drive: hdd.txt and flash_drive.txt, copies of
│   │                     # those in original_sources/alxos_dupes/ (binary, although they are called .txt)
│   └── parts/            # Blueprints of the site without codes. alx_pc/: ready-made parts for the library, parts/ (boards), devices/,
│                         # cables/, standalone/, and examples/: circuits that load a game, a picture or a song, home.html has links to them
├── tests/
│   ├── unit/             # Unit tests of the JavaScript code and of serve.js for Node (*.test.mjs)
│   └── expression2/      # E2-language tests of the project (.txt), in the same folders as those of Wiremod
├── scripts/
│   ├── manifests.mjs     # Makes the lists of files (manifests) of examples, discs, parts, E2 tests, e2files
│   ├── build_manifests.mjs   # Writes them as files
│   ├── build_e2_names.mjs    # Writes js/ui/editor/expression2/e2_names.js
│   ├── build_e2_docs.mjs     # Writes js/ui/editor/expression2/e2_docs.js
│   ├── helper_styles.mjs     # Styles of the E2 Helper for other projects, for the build
│   ├── unit_tests.mjs    # Runs unit tests, several files at once: for tests.html through serve.js, and for
│   ├── run_unit_tests.mjs    # the same in the console (npm test)
│   ├── deploy_pages.mjs  # Pushes dist/ to GitHub Pages
│   ├── fetch_sources.mjs # Brings the folders of other repositories
│   └── run_e2_tests.mjs, boot_circuit.mjs   # E2 tests and a PC circuit without a browser
├── nodes/                # Circuit world JSON files (circuit_world*.json), bios.json, plugs.json;
│                         # alx_pc_boards.json: ALX PC with boards, cables and cords
├── original_sources/     # Reference copies of the originals (git-ignored, read-only), see Original Sources
│   ├── lua_wire/         # Wiremod, its folder lua/
│   ├── lua_advdupe2/     # Advanced Duplicator 2, its folder lua/
│   ├── all_dupes/        # Old and new dupes of all kinds, to try the import with them
│   └── alxos_dupes/alx_pc/   # Dupes of ALX PC: parts/, devices/, cables/, discs/, standalone/
└── .continue/            # Continue extension configuration
```

## Beside the Layers

Beside them are `platform/` (sound, files, IndexedDB, HTTP and the keyboard of the browser), `vendor/` and the files for
scripts outside of this project: `index.js` with `createE2()` stands above `expression2/` and knows neither the
entities nor the circuit, and `editor.js` has the editor and the highlighter of `ui/editor/` without E2 itself,
with its options in `editor_completion.js` and `editor_helper.js`.

## How the Layers Were Made

Steps, each of them with all tests passing:

1. [x] `libs/lua/`
2. [x] `world/`: the classes of the world leave `core/`, `registry.world` holds one object with all of them
3. [x] `platform/`: sound, files, HTTP and keyboard
4. [x] The other folders, a unit test checks the rules for imports
5. [x] `base/program.js`, and `chip/` with one class for a chip
6. [x] `index.js`, instances of E2 that do not share anything, one time for all, a build of E2 as one file
