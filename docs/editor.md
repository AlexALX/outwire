# The E2 Editor and the Page of the Tests

Files, tabs, errors and warnings on both pages with an editor. The rules that most tasks need are in [AGENTS.md](../AGENTS.md).

- **The editor page is for one language at a time:** `editor.html` for E2, `editor.html?language=starfall` for Starfall (`getEditorPage()` and `readEditorPage()` of `passed_code.js`).
  Each has its own files, tabs, kept AdvDupe2 file and chip, so nothing in a tab has to say its language, and both can be open and run at once. They share the settings of the view.
  `editor.html` is written for E2, `showStarfallPage()` changes its texts and takes away Variables, Tokens and AST. The button "Starfall" is only
  there with the files of StarfallEx (`StarfallScripts.isThere()`). It opens the other page in the same tab of the browser: opened files come back
  with their changes, the chip starts again.
- **What runs a code is a `CodeRunner`:** `e2_runner.js` or `starfall_runner.js` in `js/ui/editor/page/`. `editor_page.js` does not ask for the language if it can ask the runner or `files.language`.
  The one of Starfall comes with `import()`, so E2 loads nothing of it.
- **E2 runs in two ways:** with the code of this project or the original one of Wiremod (`switched_runner.js`), see [original_e2.md](original_e2.md).
- **The editor page works in the same way as the nodes page:** `ViewSettings` of `js/ui/editor/page/view_settings.js`, `data-...` of the body and
  `page_frame.js`, which also has the keys. Tokens, AST and variables are long texts, so `e2_runner.js` only makes them while
  their tab can be seen. "Run" starts the tab that is shown, and the chip goes on while the user looks at others (`started`): to open something
  never runs it, as it can be a part of what runs. Only when the page opens it runs what it shows. Without any tabs from the last time it opens an example, but not after the user has
  closed them all (`isFirstTime`). A click on the error in the status line goes to its place, which `findErrorPlace()` reads from the text,
  so a new form of errors has to be known there. The right mouse button copies the whole text (`attachCopyMenu()`), as buttons cannot be
  selected. Warnings are lines in the console, and a click on one goes to its place, in the tab of the run that they are from, where the
  line is yellow and not red. Only those of the code itself are shown (`listWarnings()`): the main file can set the variables of an included one, so
  its warnings are mostly wrong, and ALX PC has thousands of them. As in the game there is one with their number at the `#include`. What is found at
  the end of the main code but is about an included file, as an unused variable, has the `file` in its `trace` and is left out.
  `print()` writes into the chat, as in the game, so the tab of the chat gets a mark while another one is open.
  The console gets one too (`NewsMarks` in `js/ui/common/news_marks.js`, on the nodes page as well), and the button of the toolbar while the tabs are
  closed. Notes on what the user has just done make none (`isQuiet`).
- **E2 files are one tree of paths**, as the folder `expression2/` of the game (`CodeFiles` in `js/ui/editor/files/code_files.js`): those of
  the site (`samples/expression2/`), and above them those of the user in IndexedDB. Of two files with the same path the one of the
  user counts, so a changed file of the site is saved under its own path, all `#include` get it, and the original is back when it is
  removed. Whatever needs a code by its path calls `read()` or `readInclude()`, never `fetch()`. A file of the user keeps the original
  that it was made from, and the manifest has hashes, so `state` tells if the site has got a newer one ("outdated"). The window
  "Compare with the Original" always shows the original as it is now and the file of the user, and is the way back to the original. The
  older one that the user has changed is only for the labels that say who has made a change, if the site has a newer one;
  "Keep Mine" makes that one the original of the file (`acceptOriginal()`). Files with a newer original are named above the list of files, and the window "Newer Originals" (`updates_modal.js`) takes the new ones or keeps
  those of the user, for several at once: never both put together, a program can break from that unnoticed. A file with the
  same text as the site has is removed by itself. Pages that are open hear of each other's changes (`subscribe()`), and what is in an
  editor without changes gets the new text. As in the game the code of a chip comes from the editor, saved or not, and its include
  files only from saved ones. Chips that run do not change before they are started again. Upper and lower case make no other file.
- **Opened files are tabs** (`EditorTabs`, shown by `createTabView()`), in this window and on the editor page, each with its own ones: only saved files are the
  same everywhere. A file has one tab, and each tab a
  `CodeEditor` of its own, which is only `visibility: hidden` while another one is shown: `display: none` would take undo and the place
  from it. localStorage has the paths, and the codes of what is not saved, so nothing is lost with a reload (IndexedDB has only what the user has
  saved: it cannot be written while a page closes). Every window has a list of its own (`TabStore` in `tab_store.js`), a reload brings it back by its name in
  sessionStorage. A window that is opened, or reloaded without tabs, gets those of all closed ones, the same file once. Which ones
  are closed is known from the locks of the browser (`navigator.locks`); without them (http in a local network) all windows share one list. Whatever reads a file for the
  user of the editor looks for its tab first. A tab without a file has `saved`, what a chip has got of it, and `origin`, the file that the
  chip has another version of.
- **The browser asks before the editor page is left** only if a tab is not saved and localStorage has no room for it (`UnsavedChanges`, as on the nodes page,
  `write()` of `EditorTabs` says so). Otherwise the tab comes back with its changes, and a question at every reload would only disturb.
- **More tabs than there is room for** (`tab_scroll.js`): two arrows and a menu with all tabs come beside "New code" and go away again, and the wheel goes
  through them above the whole line. If there is room is measured as if these buttons were not there, or they would come and go. On touch screens a finger
  moves the tabs, so only the menu is there.
- **Languages:** everything around a code (files, tabs, lists, the windows "Export", "Import" and "Compare") gets what it has to know of its language from `files.language`, a
  `CodeLanguage` of `js/ui/editor/languages/`: how paths and includes are read, the colors and the theme, what a new file has, its chips in AdvDupe2 files. So nothing there may call functions of E2 by itself. `CodeEditor`
  has the option `language`, without it the code is E2: other projects use it so.
- **The window for the codes of chips** (`createCodeModal()` of `js/ui/nodes/windows/code_modal.js`) is made once for E2 and once for Starfall, each with its own files and tabs. What is
  different is in a `ChipKind`: `e2_chips.js` and `starfall_chips.js`. What follows is about that of E2.
- **The E2 window of the nodes page** is one editor for all chips, as in the game, with the same panel with all files
  (`createLibraryPanel()`). The chip is only where the code goes: "Open code" shows the main file of the chip, or the file of it that was
  shown the last time, and "Download from Chip" lists the files that the chip has (`includeFiles`), says which ones are not the same as here, and opens them as
  tabs or saves them. If some are not the same (`updateOthers()`), this button is yellow, the status has a link to the list, and "Open code" shows the
  list by itself, but not for files with changes in their tabs: there the user knows it. Codes that it opens in tabs count as not saved from the
  start. "Upload its file again" in the menu of a chip (`uploadMain()`) needs no window. As in the game saving and uploading are two things: "Save" never changes a chip, and an upload never saves
  without asking. After a pause in typing the code is compiled as the chip would get it, which only shows what is wrong. A click on an error goes to its line, as on the editor page,
  and so does one on a line in the list of warnings, which stays open for the next one and makes room for the line. The window
  remembers its view by itself (`e2nodes.codeWindow` in localStorage).
- **The window "Export"** (`export_files_modal.js`) is the same on the editor page and in the E2 window: the shown file, the file with all that it
  includes, the opened tabs, the saved files or all files. `collectFiles()` reads them: codes of tabs are as they are in the editor, saved or not,
  "saved" and "all" are the files. One file is a `.txt`, several are a `.zip` with their folders (`js/libs/zip.js`): gz only packs one file, and
  Windows 10 does not open it. A tab without a file is called as its tab and is in no folder. An include that is not there is named, one that
  cannot be read stops the export. Sizes of files of the site come with their list (`size` in the manifest).
- **"Import"** (`createFileImport()` of `import_files.js`) opens a `.txt` in a tab. Of a `.zip` it shows the same window as "Download from Chip"
  (`createPickFilesModal()`): which files are not the same as here (`compareWithFiles()`), with their differences, to save them or to open them in
  tabs. `readZip()` unpacks 100 MB of one file at most: a small zip file can have gigabytes in it. Paths start after a folder `expression2/` if there is one. Nothing is saved before the user has chosen, and files of theirs are only
  replaced after a question. Tabs from there have an `origin`, as those from a chip.
- **"Import" of an AdvDupe2 file** (`isDupeFile()`, they are called `.txt` too; the user never reads "dupe", but "AdvDupe2") takes the codes of all
  chips in it and what they include (`listDupedCodes()` of `dupe_codes.js`, `language.dupes` knows the tables) and shows the same window, with the chips always at the top. "Save as Files" opens the main files of the chosen chips
  in tabs too, and so does an import without any differences, which shows no window. Codes that are the same as here are opened as the files that they are. Chips of one dupe can have different versions of a file, as they were
  uploaded on different days: the window says from which chip each one is, and only one version can be chosen. A chip without a file (`path` is "") is
  called by its name, and saving asks for its path.
- **The AdvDupe2 file stays after the import** (`KeptDupe`, only the last one of each language, in a database of its own, shared by all pages) until the user puts it
  away: it is above the list of files, in the toolbar (`dupe_button.js`, as the panel and the status line can be closed) and in the window "Export". `createExportDupeModal()` lists what is another code here now (`listChanges()`): a tab that
  was opened from the file counts first, it is found by its `note` (`getDupeNote()`), then the file that this tab was saved as, under whatever name (`follow()`, `onSaved` of `EditorTabs`), then the
  tab or the file with the path. A chip without a path is never looked for by its name: many are called "generic". Only what has changed since the import is
  chosen at first (`known`): files that were not the same from the start are maybe not meant. `updateDupe()` changes the chosen codes in all chips that have them and
  leaves everything else. Such a chip gets its ports, its name and exactly the files that it includes now, and loses its variables if the user does not
  want to keep them. A code with errors is only exported after a question, as the game can have functions that this project does not have. Wires of
  inputs that are gone stay in the file, the game says so and goes on. The kept file itself never changes, so every export begins with the original.
- **The file of an `#include` opens from the code** (`include_link.js`, option `onOpenInclude` of `CodeEditor`): a click on its name only puts
  the cursor there, or the path could not be edited, and shows a button "Open" beside the line, which goes away with the next key. Ctrl+click
  opens it at once. Under the mouse the name has gray dots below it, with Ctrl a line. The text field covers the colored text, so the place of the name is measured there.
- **Suggestions while typing** (`CompletionList` of `completion_list.js`, a part of `createCompletion()`) are the auto completion of the game:
  `findContext()` says what can be at the cursor, in a code that no compiler takes yet, and `findSuggestions()` what goes with the word. More than in the game:
  methods of the type before the ":" come first (`findValueType()`, only a guess: a type that is not known shows the methods of all), and functions of the
  user and of included files are there too. The list never takes a key that the user needs for the code: Enter makes a new line after a whole name, unless
  the arrows have chosen something. Escape closes only the list, not the window. It is opened in `update()`, after the code is drawn, as its place
  is measured there. Functions of included files come from `setIncludes()`, which the highlighter needs too: `watchIncludes()` reads the files again
  after the user has changed the lines with `#include`.
- **The path of an `#include`** is suggested in its quotes (`findFiles()`), from the list of `CodeFiles`: any part of the path finds it, files beside the opened one
  come first, those that are included already last, and the opened one is not there. The tabs give the list (`getFiles` in `tab_view.js`), other projects can do the same.
- **What a suggestion writes** (`getInsertion()`): functions and `if`, `while`, `for` get their brackets with the cursor in them, words that always have
  something behind them get a space (`ENDS`, `TYPE_ENDS` in `completion.js`), `return` only in a function that gives a value back (`returnsValue()`).
  `InsertedEnds` takes care that nothing of it gets in the way: a ")" that the user types too goes over the one that is there, and the space goes away before
  a ":" or a new line. Whatever writes into the code for the user goes through its `insert()`.
- **The arguments of a function** (`ArgumentHint`) are above the line while the user types in its brackets, with the one at the cursor marked. `findCall()` finds the call
  and `findSignatures()` which functions of this name fit to the arguments that are there. It is updated after the list of suggestions, as it takes the side
  that the list leaves free. After Escape it stays closed for this call, Ctrl+Space shows it again.
- **The "E2 Helper"** (`createE2Helper()` of `e2_helper.js`, F1 or Ctrl+Q, `open()` gets the editor that it writes into) shows all functions, events and constants on both pages, `searchReference()` finds
  them. It has the switch that turns the suggestions off, for both pages (`e2editor.helper` in localStorage). The descriptions of both are in
  `e2_docs.js`, made by `scripts/build_e2_docs.mjs` from those of Wiremod. It has 300 KB, so it is only loaded with the first suggestion or
  the helper, by `loadE2Reference()`. Suggestions are only what this project has, the helper can show what only the game has too. A test compares the file with the registry.
  What a function or an event cannot do here although it does it in the game (`limit` of its entry) is shown in the color of warnings by both. The texts are in
  `scripts/e2_limits.mjs`, the script puts them into `e2_docs.js` and fails for a name that is not here. With `isForGame` they are not shown: the codes are for the game then.
- **What they know of a language** comes from outside, as the option `assist` of `createCompletion()` (`CodeAssist` in `expression2/e2_assist.js`) and as the
  `HelperLanguage` of `createCodeHelper()` (`code_helper.js`), which `createE2Helper()` and `createStarfallHelper()` only fill. `assist/` never asks E2 or Starfall for something
  by itself. That of Starfall is described in [starfall.md](starfall.md).
- **The main file belongs to the chip, not to the files** (`config.codeFile` with `path` and `isEdited`, `filepath` in dupes of the game): one
  file can be included by several others that chips run. While the opened file is a part of the program of the chip, the chip keeps its main file,
  any other opened file becomes the new one, and the user can choose (`ChipTarget`). `isEdited` says that the chip has a code of its own and not
  that of the file. What a chip has included comes from the chip itself, the other files that include one from `findMains()` of
  `CodeFiles`, for which the manifest has `includes`. The editor page has no main file: "Run" runs what is opened.
- **The text field knows no language:** `CodeEditor` in `field/` gets a `FieldLanguage`, `E2_FIELD` or `STARFALL_FIELD` (`e2_field.js`, `starfall_field.js`), and the
  `CodeLanguage` of our pages has all of it too. The files for other projects, `js/editor.js` and `js/starfall_editor.js`, give it their own one, so none of them loads the other language.
- **The editor works without E2** (`js/editor.js`): `js/ui/editor/field/` and what it needs import nothing of the
  other layers, and `css/expression2/e2_editor.css` uses no other styles. What is not in its `names` is red, as functions of
  disabled extensions in the game. Our pages give it the registry that runs the chips. Without E2 there are two sets in
  `e2_names.js`: `E2_NAMES`, all of Wiremod and the default, and `E2JS_NAMES`, only what this project has. A test
  compares it with the registry, so run the script after new functions.
- **Suggestions and the E2 Helper are options of `CodeEditor`** (`completion`, `helper`) that it gets from outside and never imports: they are as big
  as all the rest of it. `createCompletion()` of `assist/auto_completion.js` puts the list, the arguments and `InsertedEnds` together, and the
  editor only calls `insert()`, `update()`, `close()` and `handleKey()` of it. Other projects have a file for each, `js/editor_completion.js` and
  `js/editor_helper.js`, with styles of their own. Our pages open the helper with keys of the whole page, so they do not give it to the editor.
  Those of Starfall are `js/starfall_editor.js`, `starfall_editor_completion.js` and `starfall_editor_helper.js`. A test checks what comes along with each of these files.
- **Styles of the helper for other projects:** its window needs `css/base.css` (colors, sizes, icons, search field) and `css/window.css` (frame, buttons and
  fields of all windows) too. `npm run build:e2` and `npm run build:starfall` put them into one file with `@scope`, see `scripts/helper_styles.mjs`, so nothing of it
  changes the page around. A variable or a class that the helper needs has to be in these three files, a test checks the variables.
- **The page of the tests** has the frame of the editor page too: `TestRunner` (`js/ui/tests/test_runner.js`) knows nothing of the
  page and only says that something has changed, `tests_page.js` then draws at most once per frame. The list has a part for every
  folder of E2 tests and every file with unit tests, and only parts with other HTML are drawn again. A test keeps its old result until
  the new one is there (`waiting`). A file with unit tests is one test with the status "NEW" until it has run, as only Node knows what
  is in it, and the server only runs whole files. "Open in editor" is `editor.html#test=...` (`test_link.js`): the editor page runs what it
  opens, so it only takes paths of E2 tests from its address.
