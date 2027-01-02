# Commands, Tests, Sources and Deploy

What is around the code. The rules that most tasks need are in [AGENTS.md](../AGENTS.md).

## How To Run

Node 24 or newer must be installed; nothing else is needed.

```powershell
# Bring the folders of other repositories (needs git): once after cloning, later to update them
npm run fetch

# The files of StarfallEx, only for who wants Starfall chips (npm run fetch-starfall is the same)
npm run fetch-sf

# The original E2 of Wiremod, only for who wants its slow mode on the nodes page or scripts/compare_e2.mjs
npm run fetch-wire

# Start the dev server (serves the repo root and always fresh manifests), the same as: node serve.js
# Another port than 8080: npm run serve 8081
npm run serve
# Then open http://127.0.0.1:8080/editor.html  (E2 code editor, with ?language=starfall that of Starfall)
# or                    http://127.0.0.1:8080/tests.html (E2 test runner, also runs the unit tests)
# or                    http://127.0.0.1:8080/nodes.html (circuit node editor)
# Addresses without ".html" work too, as on GitHub Pages: http://127.0.0.1:8080/nodes

# Run the unit tests of the JavaScript code and of the dev server, up to eight files at once
npm test
# Only files with these words in their names, or one file with the whole output of Node
npm test cables touch
node tests/unit/<name>.test.mjs

# Write the manifests as files: only for opening the project through another web server
node scripts/build_manifests.mjs

# Compare the E2 of this project with the original one of Wiremod, see Tests
node scripts/compare_e2.mjs

# Write the names of E2 for the editor without E2 (js/ui/editor/expression2/e2_names.js): after new functions of E2 here or a
# new version of Wiremod in original_sources/
node scripts/build_e2_names.mjs
# Write what they are for (js/ui/editor/expression2/e2_docs.js), at the same times and after a changed cost
node scripts/build_e2_docs.mjs
# Write the names of Starfall for its colors (js/ui/editor/starfall/starfall_names.js): after a new version of StarfallEx, needs its whole folder
node scripts/build_starfall_names.mjs <folder of StarfallEx>
# Write what they are for (js/ui/editor/starfall/starfall_docs.js), at the same times and after a change in scripts/starfall_limits.mjs
node scripts/build_starfall_docs.mjs <folder of StarfallEx>
```

Everything is plain ES modules loaded directly by the browser, there is no lint config. Browsers do not
load modules of a page that is opened as a file (`file://`), so every page has a note about it
(`#load-note`), which its script removes first (`removeLoadNote()`).

## Browsers

The oldest browsers that the pages have to work in, the target for now is an iPhone 7 with iOS 15.8:

| Browser | Oldest version | Which devices |
| --- | --- | --- |
| Safari, and all browsers of an iPhone or iPad | 15.4 | iOS and iPadOS 15.4, so iPhone 6s and newer |
| Chrome and Edge for Windows | 109 | Windows 7 and newer, it is the last version for 7 and 8.1 |
| Firefox for Windows | 115 | Windows 7 and newer, the ESR version is the last one for 7 and 8.1 |
| Chrome for Android | 109 | Android 7 and newer, the last version for Android 6 is 106 |
| Firefox for Android | 115 | Android 5 and newer, the last version for Android 5 to 7 is 143 |

- **Newer functions of JavaScript** need a replacement in `js/platform/old_browsers.js`. Each page loads it as a usual script before its modules.
  Syntax cannot be replaced: one regular expression with a lookbehind (`(?<!...)`) in any module stops the whole page in Safari before 16.4.
  `matchAfter()` in `lua_context.js` does the same without it. `old_browsers.test.mjs` looks for what is known to be too new.
- **The worker** of discs does not get these replacements, its modules have to do without them.
- **Newer CSS** needs a replacement in `css/old_browsers.css`, the last file of each page. Its link is in the body, or Vite
  would put it before the others. Two lines in one rule do not work if there is a `var()` in the
  newer one: the browser takes it and then has no value at all. No nested rules, and no `:popover-open`: an unknown selector removes the whole rule.
  Elements above everything are made with `createTopLayer()`, they have the class `is-open`.
- **Older browsers** get the note of the page with these versions. The same script finds them by what they do not have. To see the note, open a page with
  `?oldbrowser`, such as `nodes.html?oldbrowser`. The versions are also in the HTML of the three pages and in `TARGET` of `vite.config.js`.
- **What is missing in Safari 15:** it cannot unpack compressed .zip files, and a disc has no reflections.
- **WebAssembly in Safari 15** needs `'unsafe-eval'` in the Content-Security-Policy, which only this browser gets, see `script_policy.js` in
  [starfall.md](starfall.md). `canRunLua()` has to make an instance to notice that it is refused, modules are not. Not seen running on a device yet.
- **To test without such a device:** Playwright has old versions for Windows, 1.22 comes with WebKit 15.4, 1.29 with Chromium 109 and 1.37 with Firefox 115.
  This WebKit has no WebAssembly, but container queries, which Safari only has since 16.

## Tests

- **Two test systems exist:**
  1. E2-language tests (`.txt` with a `## SHOULD_...` header), run by `tests.html` in the browser
     or by `node scripts/run_e2_tests.mjs`: those of the project in `tests/expression2/`, those of
     Wiremod in `external/tests/`. New tests go to `tests/expression2/`.
  2. `tests/unit/*.test.mjs` — Node unit tests for the JS host code and `serve.js` (run with `node`).
     "Run unit tests" of `tests.html` runs them too, but not in the browser: `serve.js` does it
     (`api/unit-tests`), up to eight files at once, and sends each result when it is there. With any other server, also on the
     published site, the button is off and the list says why (`reason` in `TEST_SETS`).
     `tests.html?nounit` shows that with `serve.js` too. They only run when the user asks for them, never together with the E2 tests.

  What a script can check by itself with `assert()` in its first execution is an E2 test. It has to
  pass in the game too (the console command `e2test`), and there it runs without a chip:
  `entity()` and `owner()` are the world, which is not valid. `js/expression2/e2tests.js` does the same.
  Extensions that are off in the game by default (`gtable`, `wiring`, `remoteupload`) are not there.
  Node tests are for the rest: ticks, inputs, chips and other entities, printed text and the page.

- **Comparison with the original:** `node scripts/compare_e2.mjs` runs the original E2 of Wiremod in Lua (`npm run fetch-wire`, see
  [original_e2.md](original_e2.md)), without the game. It compares what functions return and cost, and for all E2 tests and examples, or for your own files and folders:
  whether they run, what they print, their outputs and `@persist` variables, and their cost. Its header has the options.
  It is a tool to find differences and no test: what the chips do with entities, sound, files and EGP depends on the game around them, and there the
  functions of the game are ours too (`js/glua/game/`). Nothing else may import `scripts/e2_original.mjs`.

## The Dev Server and Its Files

- **Manifests:** pages get lists of files (examples, discs, parts, E2 tests, `e2files/`) from
  `manifest.json` of the folder, always by the same address. `serve.js` does not read these files
  but makes the lists for each request, and `npm run build` writes fresh ones into `dist/`, so
  nothing has to be regenerated by hand. The files in the project are for other web servers only
  and can be out of date. Everything about them is in `scripts/manifests.mjs`.
- **Folders with many small codes** (`PACKED_FOLDERS` in `scripts/manifests.mjs`: examples of E2, Starfall, the original E2, E2 tests) get a file `codes.json` with all of them
  in the build, because a request for each takes many seconds on a static host. `<meta name="e2js-packs">`, which only the build writes, tells the pages
  which folders have it. Pages read such folders with `createPackedFiles()` (`js/ui/common/packed_files.js`), which loads single files with `serve.js`,
  and also if `codes.json` is missing or does not have a file. A new folder of this kind needs both: a line in the list and this function.
  The same `<meta>` is `isBuiltSite()`: the page of the tests does not ask for unit tests then, on any server and not only on GitHub Pages.
- **Security:** `serve.js` validates e2files paths (no traversal, no backslashes). It runs unit tests
  only for its own page (`Origin` and `Host` of the request) and only files of `tests/unit/`, or any site
  that is open in the browser could start programs. Keep that behavior when touching it.
- **Folders of other repositories:** `external/`, `samples/discs/`, `samples/starfall/alx_pc/` and `samples/expression2/alx_pc/`
  (which is there because of the paths in `#include`) are git-ignored copies of folders of
  AlexALX/wiremod_e2_os, wiremod/wire and thegrb93/StarfallEx. Changes in them have to be made in
  their own repositories, `npm run fetch` replaces them here with the newest versions (it asks
  before), and `npm run fetch-sf` those of Starfall (also its codes of ALX PC) and `npm run fetch-wire` those of the original E2, which a plain `npm run fetch` leaves alone. `npm run fetch-all` brings everything. Their interpreter comes from the newest
  release of AlexALX/lua51_glua, and only if the files have the hashes that GitHub tells for them. The list is in `scripts/fetch_sources.mjs`, also the names that discs get here: the
  page shows a disc by the name of its file.

## Original Sources

`original_sources/` holds copies of the originals that this project follows. It is git-ignored, so a
fresh clone does not have it, and `npm run fetch` does not bring it. Nothing in the project may need it to run.

- **`wire/`** is the repository of Wiremod, its Lua code is in `wire/lua/`. Use it as the source of truth when matching original
  behavior, e.g. `entities/gmod_wire_expression2/core/*.lua` (E2 libraries),
  `entities/gmod_wire_expression2/base/` (compiler/runtime), `entities/gmod_wire_keyboard/`
  (Wire Keyboard), `wire/` (shared wire code).
- **`lua_advdupe2/`** is the Lua code of Advanced Duplicator 2, the reference for `js/libs/advdupe2.js`. `decodeDupe()` reads its revisions 3 to 5 and
  the files of the old Advanced Duplicator (`js/libs/advdupe1.js`, they start with `[Info]`), and gives the same tables for all of them. Revisions 1 and 2, from its
  first days, are refused. `encodeDupe()` always writes revision 5.
- **`all_dupes/`** has several hundred old and new dupes, to try the import, the export and the layout of cards with something real. No test may need them, and
  nothing of them may get into a test or another file here: they are not all by AlexALX.
- **Paths in comments** of `js/` are those in the repository of the addon: `lua/wire/von.lua` is
  `original_sources/wire/lua/wire/von.lua` here.
- **`alxos_dupes/alx_pc/`** has the dupes of ALX PC as they are in the game, a copy of `advdupe2/alx_pc/`
  of AlexALX/wiremod_e2_os. They are for later, nothing uses them yet. Like the discs they are binary
  AdvDupe2 files, although they are called `.txt`: read them with `decodeDupe()` of `js/libs/advdupe2.js`, never as text. The code
  of a chip is `readDupeCode()` of its `_original`: Wiremod writes single bytes instead of quotes and ends of lines.
  The files in `discs/` are the same as those in `samples/discs/`, which the pages use.
- **Never search or read files outside the project folder.** Everything needed is inside it.
- Do not edit files in `original_sources/`; they are reference material only.

## Build And Deploy

Vite makes a version of the site for a static host such as GitHub Pages. Only this needs
`npm install`; development and tests work without it.

```powershell
npm install          # once
npm run build        # makes dist/
npm run preview      # shows dist/ in the browser
npm run deploy https://github.com/<user>/<repository>.git   # build + push to the branch gh-pages
npm run build:e2     # makes dist_e2/ for other projects: e2.js (js/index.js with all that it imports),
                     # e2_editor.js (js/editor.js, only the editor) and its options e2_editor_completion.js and
                     # e2_editor_helper.js, with a .css for each; all of them share the other e2_editor_*.js
npm run build:starfall   # makes dist_starfall/, the same for Starfall codes: only the editor and its options
```

- **Licenses:** the site gets all of `licenses/`. The builds for other projects only get those of the parts that are in them (`scripts/build_licenses.mjs`), by the
  paths in the second column of `licenses/README.md`. So a part needs exact paths there, not only `js/`.
- **Version:** `ver.txt` has it, one line such as `1.0.0`. Only the owner of the project changes it, by hand before a deploy. The build copies
  the file into `dist/`, and the window "About" of all pages reads it.
- **What is new:** `CHANGELOG.md` has it, the newest version at the top as `## 1.1.0 - some words` and below it a text with the formatting of
  `text_markup.js` (lists, bold, links). Each point is one line, however long: the window shows a line break as one. After a deploy those who were on the site before see once everything above the version that they
  know. A version without an entry there shows no window, so small fixes can go without one.
- **First deploy:** after it, choose in the settings of the repository on GitHub: Pages ->
  "Deploy from a branch" -> `gh-pages`, `/ (root)`. The site gets the address
  `https://<user>.github.io/<repository>/`. Later deploys only need the command.
- **Deploy from a computer that has all files:** `external/`, the ALX PC examples and
  `samples/discs/` are git-ignored. In a fresh clone `npm run fetch` brings all that the site needs.
- **What is published** is set in `vite.config.js`: all pages, `samples/` (without
  `expression2/test/`), `external/sound/`, the E2 tests (`tests/expression2/`, `external/tests/`) and the licenses. The unit tests, `nodes/` and
  `e2files/` are not: visitors add their own files and sounds in the window "Files and Sounds".
- **Address of the site:** the pages have it in `og:image`, because messengers need the whole address of `preview.png`. Change it there if the site moves.
- **Start page:** `index.html` only leads to the editor.
- **Code has to work both ways:** no features of Vite in `js/` (`import.meta.env`, imports of CSS
  or JSON), files are loaded by paths relative to the page (`./samples/...`, not `import.meta.url`),
  nothing may need `serve.js`, and the case of file names matters on GitHub Pages.
