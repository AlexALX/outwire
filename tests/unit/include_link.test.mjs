// The file of an #include that opens from the code: where its path is, and where the button for it goes.
import test from "node:test";
import assert from "node:assert/strict";
import { findIncludePath } from "../../js/ui/editor/expression2/include_files.js";
import { placeOpenButton } from "../../js/ui/editor/field/include_link.js";

test("the path of an include in its line", () => {
  assert.deepEqual(findIncludePath('#include "my/lib"'), { path: "my/lib", start: 10, end: 16 });
  assert.deepEqual(findIncludePath('  #include  "lib.txt" # why\n'), { path: "lib.txt", start: 13, end: 20 });
  for (const line of ['# #include "lib"', 'print("#include")', "#include", '#include ""', '#include " "', '#include "li', ""]) {
    assert.equal(findIncludePath(line), null, line);
  }
});

test("the button covers no code beside its line, and never leaves what can be seen", () => {
  const button = { width: 50, height: 22 }, view = { width: 400, height: 300 };
  const line = { end: 210, top: 40, bottom: 61 };
  assert.deepEqual(placeOpenButton(line, button, view), { left: 222, top: 39.5 });
  assert.deepEqual(placeOpenButton({ ...line, end: 380 }, button, view), { left: 344, top: 61 }, "below, there is no room");
  assert.deepEqual(placeOpenButton({ ...line, end: -50 }, button, view), { left: 344, top: 61 }, "it is scrolled away");
  assert.deepEqual(placeOpenButton({ ...line, end: 380, top: 280, bottom: 301 }, button, view), { left: 344, top: 258 }, "the last line");
});
