# Use Outwire In Other Projects

E2 and its editor work without the pages of this project: run chips in Node or on a page of your own, or only show E2 code
with the colors of the game. There is an editor for [Starfall codes](#the-editor-for-starfall) too. What the project itself is, is in the [README](../README.md).

## Use E2 in another project

E2 also runs without the pages, in Node and in browsers. Import [js/index.js](../js/index.js), it is
the only file that you need to know (for the editor without E2 see [below](#use-only-the-editor)):

```js
import { createE2 } from "./outwire/js/index.js";

const e2 = createE2({
  onPrint: (text) => console.log(text),
  loadInclude: (path) => { throw new Error(`No file ${path}`); } // gives the code for #include
});

const chip = await e2.createChip(`
@name Counter
@inputs Step
@outputs Count
timer("count", 1000)
if (clk("count")) {
    Count += Step
    print("Count: " + Count)
}`);

chip.ports.setInput("Step", 5);
e2.start(); // time passes until e2.stop(), or call e2.step(ms) in your own loop

setTimeout(() => {
  console.log(chip.vars.Count);
  chip.remove();
  e2.stop();
}, 3500);
```

- **Errors:** `createChip()` rejects if the code is wrong or fails in its first run. If a chip fails
  later, only this chip stops and `onError` gets the error.
- **Sound, files and HTTP:** there is no sound, files are kept in memory and requests fail, unless you
  give `createE2()` the options `sound`, `files` and `http`. They are described at
  `createCoreRegistry()` in [js/expression2/core/init.js](../js/expression2/core/init.js).
- **Several worlds:** each `createE2()` makes its own one with its players, chat, settings and time.
  Chips see only those of their world.
- **One file:** `npm install` and `npm run build:e2` make `dist_e2/e2.js`, which works like `js/index.js`.
  Keep `LICENSE` and `licenses/` from the same folder with it.

## Use only the editor

[js/editor.js](../js/editor.js) shows E2 code with the colors of the game, as text on a page or in an editor. It
does not run the code, so it is small: 60 KB instead of 700, 20 KB compressed. `npm install` and
`npm run build:e2` make all files that start with `e2_editor` in `dist_e2/`. Copy them with the licenses,
a page only loads what it uses:

```html
<link rel="stylesheet" href="./e2_editor.css">

<pre class="e2-code">print("Hello")</pre>
<div id="editor" style="height: 400px"></div>

<script type="module">
  import { highlightE2, CodeEditor } from "./e2_editor.js";

  for (const pre of document.querySelectorAll("pre.e2-code")) pre.innerHTML = highlightE2(pre.textContent);

  const editor = new CodeEditor(document.getElementById("editor"), {
    code: "@name Test\nprint(\"Hello\")",
    onInput: (code) => console.log(code)
  });
</script>
```

- **`highlightE2(code)`** gives HTML, also in Node. It needs the class `e2-code` around it.
- **`CodeEditor`** has line numbers, Tab and Ctrl+D (repeats a line). `editor.code` is its text,
  `editor.setCode(code)` shows another one, and `editor.textarea` is the text field, for example for
  `readOnly`. Without a height it is as high as the code.
- **Look:** the colors and the font are variables of the styles, `#editor { --e2-comment: green; font-size: 16px; }`.
- **Names:** by default everything that Wiremod has is known, with all its extensions, and other names are red.
  To see as in the game what is not connected, give another set of names, `highlightE2(code, E2JS_NAMES)` or
  `new CodeEditor(element, { names: E2JS_NAMES })`. `E2JS_NAMES` is what this project can run, it comes from the
  same file. A page that runs E2 can give `e2.registry` instead, and [js/editor.js](../js/editor.js) shows how to make
  a set of your own.
- **Files of `#include`:** `editor.setIncludes([code, code])` and `highlightE2(code, E2_NAMES, [code, code])`
  take their codes, so that functions from them are not red.

Suggestions while typing and the window "E2 Helper" are options in files of their own, each of them adds about 50 KB
(17 KB compressed), and both together 75 KB. The descriptions of all functions, 290 KB, are loaded when they are needed
for the first time.

```html
<link rel="stylesheet" href="./e2_editor.css">
<link rel="stylesheet" href="./e2_editor_completion.css">
<link rel="stylesheet" href="./e2_editor_helper.css">

<button id="help">E2 Helper</button>
<div id="editor" style="height: 400px"></div>

<script type="module">
  import { CodeEditor } from "./e2_editor.js";
  import { createCompletion } from "./e2_editor_completion.js";
  import { createE2Helper } from "./e2_editor_helper.js";

  const helper = createE2Helper({ isForGame: true });
  const editor = new CodeEditor(document.getElementById("editor"), {
    completion: createCompletion(helper.completion),
    helper
  });
  document.getElementById("help").addEventListener("click", () => helper.open(editor));
</script>
```

- **Only suggestions:** `completion: createCompletion({ isForGame: true })`. Ctrl+Space shows them at any place.
- **Only the E2 Helper:** `createE2Helper({ isForGame: true, hasCompletion: false })`, then its window has no switch for
  the suggestions. F1 and Ctrl+Q open it in the editor that has the option `helper`.
- **`isForGame`** also shows what only the game has, without it only what this project can run, with warnings of what functions
  cannot do here.
- **Browsers:** the styles of the E2 Helper need `@scope`: Chrome 118, Safari 17.4, Firefox 146 or newer.

## The editor for Starfall

[js/starfall_editor.js](../js/starfall_editor.js) is the same editor for the code of Starfall chips, with the colors of StarfallEx. It does not run the
code and loads nothing of E2 or Lua: 70 KB, 25 KB compressed. `npm install` and `npm run build:starfall` make it in `dist_starfall/`. Copy its
files with the licenses, a page only loads what it uses:

```html
<link rel="stylesheet" href="./starfall_editor.css">
<link rel="stylesheet" href="./starfall_editor_completion.css">
<link rel="stylesheet" href="./starfall_editor_helper.css">

<pre class="e2-code starfall-theme">print("Hello")</pre>
<button id="help">Starfall Helper</button>
<div id="editor" style="height: 400px"></div>

<script type="module">
  import { highlightStarfall, CodeEditor } from "./starfall_editor.js";
  import { createCompletion } from "./starfall_editor_completion.js";
  import { createStarfallHelper } from "./starfall_editor_helper.js";

  for (const pre of document.querySelectorAll("pre.e2-code")) pre.innerHTML = highlightStarfall(pre.textContent);

  const helper = createStarfallHelper({ isForGame: true });
  const editor = new CodeEditor(document.getElementById("editor"), {
    code: "--@name Test\n--@server\n\nprint(\"Hello\")",
    onInput: (code) => console.log(code),
    completion: createCompletion(helper.completion),
    helper
  });
  document.getElementById("help").addEventListener("click", () => helper.open(editor));
</script>
```

- **`CodeEditor`, `createCompletion()` and the helper** have the same options as [those of E2](#use-only-the-editor), only without `names`: colors do
  not depend on what exists. Without `completion` and `helper` a page needs only `starfall_editor.js` and `starfall_editor.css`.
- **Size:** suggestions and the helper add about 65 KB each (22 KB compressed), both together 90 KB. The descriptions of StarfallEx, 560 KB (115 KB
  compressed), are loaded when they are needed for the first time.
- **Look:** the colors are the variables `--sf-...` of the class `starfall-theme`, which the editor sets by itself: `#editor { --sf-comment: green; }`.
- **Both editors on one page:** the classes of both are the same, `starfall_editor.css` has all that `e2_editor.css` has.
