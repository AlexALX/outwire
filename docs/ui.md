# Windows, Hints, Text Sizes and Touch Screens

What all pages have in common. The rules that most tasks need are in [AGENTS.md](../AGENTS.md).

- **All windows look the same:** a `<dialog>` of `createDialog()` with the class `window`, the top from `drawHeader()`, then
  `window-body` or `window-form` and a `window-footer` with the main button (`primary`) at the end, quiet ones are `ghost`.
  `window.css` gives buttons and fields their look through `:where(.window)`, so any class can change it. Questions come from
  `askConfirm()` and `askText()` (`ask_modal.js`), not from `confirm()` and `prompt()` of the browser: those stop the circuit.
- **The name of the page in the toolbar opens the window "About"** (`about_modal.js`): what the page is for, the project, its links and the
  disclaimer. All of its texts and addresses are in `PAGES` and `PROJECT` there, a link without `href` is shown as not there yet. Whatever has
  `data-about` opens it: on phones the toolbar has no room for the name, so the menu "More" has a line for it there.
- **Visitors are greeted by a window** (`welcome_modal.js`) each time they open the editor or the nodes page, until they tick "Do not show again"
  (`e2js.welcome` in localStorage). Its links are those of `PROJECT` too. If `CHANGELOG.md` has a
  version that they do not know yet, they get "What's New" (`news_modal.js`) after it, also if the welcome is switched off. A test with a new browser profile
  has to set `{"hidden":true}` there first, or the window covers the page.
- **Windows that take files of the user say that nothing is uploaded:** `addLocalNote()` (`local_note.js`), as a strip where there is little room.
  Its cross hides it in all windows for good (`e2js.localNote` in localStorage). "Import" of E2 codes only says it in its hint (`LOCAL_HINT`).
- **What takes long runs in `run()` of the `BusyWindow`** (`busy_window.js`). The browser keeps the clicks that come while the page hangs, and
  three of them on "Full PC" made three computers. The window is there from the start and stays until those clicks have come, but can only be
  seen after 0.2 s, or at once after `show()`. The work has to let the browser draw now and then, `setProgress()` does it.
- **No `title` for hints:** `data-hint` has the text and `data-hint-key` the key that does the same, `hints.js` shows them on all
  pages, a unit test looks for forgotten ones. A `title` was also the name for those who do not see the page, so a button with only
  an icon needs an `aria-label`. Ports, wires and beams have hints of their own on the canvas with the same class `hint`.
- **The text has three sizes**, one setting for the page (`--text-...` in `page.css`) and one for the cards (`--card-...` in
  `nodes_page.css`) or the code, no sizes in pixels. Whatever the size is, headers and rows of cards keep their heights, or the cards would not
  fit any more on their boards and in their slots, and `CONNECTOR_Y` would be wrong.
- **All pages are hidden until their script runs** (`.page.is-loading`): the browser draws the HTML 0.1 to 1 s earlier, without
  icons and with panels in wrong places. So what can be shown at once has to come before the first `await`, as `activateLast()` of the tabs does.
- **Phones and tablets:** `@media (pointer: coarse)` at the end of `page.css` makes buttons and rows bigger, no page has other HTML for
  them. What does not fit into a toolbar goes into its menu "More", the smallest `data-overflow` first, so a new button of a toolbar needs
  one. A narrow nodes page (`NARROW` in `view_settings.js`, `data-narrow` of the body) starts with closed panels and has only one big one
  at a time, which is not saved; `settings.get()` knows it, so nobody else has to ask. Its inspector is opened by the button with the name
  of what is selected, below the canvas if the page is upright. Pages are `100dvh` high, not `100vh`. The big windows have the whole
  screen there, and those of discs and drives show one of their lists at a time (`attachPaneTabs()`), so look at a new part of a window
  at 390 x 844 and at 844 x 390 too. What only a finger needs has the class `touch-only`.
- **Texts with formatting that somebody else may have written** go through `showMarkup()` (`markup_view.js`) or `parseMarkup()`
  (`js/libs/text_markup.js`), never through `innerHTML`. They need the class `markup`, by which `guardLinks()` finds their links too.
- **Files and sounds for chips** are in the window "Files and Sounds" (button "Data", `user_files_modal.js`) of both pages, IndexedDB keeps them
  (`UserFiles` in `js/platform/user_files.js`). Their paths start with `e2files/` for `fileLoad()`, `sf_filedata/` for `file.read()` of Starfall (the nodes page shows this list if Starfall is there, and the editor page for Starfall instead of that of E2) or `sound/` for `soundPlay()`, big and
  small letters are the same there. They are used before the files of the site with the same paths (`e2files/` of the local server,
  `external/sound/`). The right mouse button or a long press on a file copies its name, or its path as a chip needs it.
  E2 and Starfall chips do not see the files of each other, as in the game (decision of the user), but this menu copies or moves a file or a folder to the
  same place in the other list, if the site has Starfall. The editor page only shows one of these lists, so the message says where the files are. What a chip writes can be read at once and is saved after a pause. Blueprints never contain them, which this window and the one that saves a circuit say.
- **Only types of the list in `js/libs/files.js`** can be added, read and written: that of the game (`file_extensions` of `e2lib.lua`) and more that is only
  data, also the files of ALX OS. Nothing that a computer can run, or a page with scripts (.html, .svg), may get into it. The window "Save File" (`written_file_modal.js`) refuses all other files of chips as unsafe (only .sys of ALX OS becomes .sys.txt), and a .zip if something else is in it.
  Other than in the game `fileList()` shows
  all of these types and not only .txt (decision of the user).
- **No keyboard on a touch screen:** whatever only a key does cannot be done there, so it needs a button or a line in a menu too. The one
  of the phone only comes for text fields, and nothing may focus one by itself (`openDialog()` takes care of it). It has no arrow keys
  either, so `InputHistory` (`input_history.js`) of the console and the chat puts two buttons beside the field. While "Player Input"
  is on, `attachScreenKeyboard()` shows keys of our own, which go through `pressKey()` and `releaseKey()` of the `PlayerInputController`
  like the real ones: a short tap on Shift, Ctrl or Alt keeps it for the next key.
