// What errors and warnings of the compiler and of running chips say about their place, in the forms that they really have.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { createProgram } from "../../js/expression2/base/program.js";
import { findErrorPlace, listWarnings, shortenError } from "../../js/ui/editor/expression2/compiler_messages.js";

test("every error says where it is, also in an included file", async () => {
  const registry = createCoreRegistry();
  const getPlace = async (main, lib) => {
    const loadInclude = async () => {
      if (lib === undefined) throw new Error("no such file");
      return lib;
    };
    const text = await createChip(main, registry, { entryFile: "my/main.txt", loadInclude }).then(() => "", (err) => err.message);
    const { file, line, column } = findErrorPlace(text) ?? {};
    return `${file}:${line}:${column}`;
  };
  const own = { "X = 1\n@inputs B": "my/main.txt:2:1", "X = 1 § 2": ":1:7", "\nX = = 2": ":2:5", "\nX = nothing(1)": "my/main.txt:2:5", '@strict\n  error("ups")': ":2:3" };
  for (const [code, place] of Object.entries(own)) assert.equal(await getPlace(code), place, code);
  const included = {
    "X = 1\n@inputs B": "2:1", "X = 1 § 2": "1:7", "\nX = = 2": "2:5", "\nX = nothing(1)": "2:5",
    'function foo() {\n  error("ups")\n}': "2:3"
  };
  for (const [code, place] of Object.entries(included)) {
    assert.equal(await getPlace('@strict\n#include "my/lib"\nfoo()', code), `my/lib.txt:${place}`, code);
  }
  assert.equal(await getPlace('@strict\n#include "my/lib"'), "my/main.txt:2:1", "the file is not there");
  await assert.rejects(createChip('\n#include "my/lib"', registry, { entryFile: "my/main.txt", loadInclude: async () => "X = nothing(1)" }),
    /^Error: \[Compiler Error\] my\/main\.txt:2:1: include 'my\/lib' -> \[Compiler Error\] my\/lib\.txt:1:5: No such function/);
  assert.equal(findErrorPlace("[E2 Error] tick quota exceeded"), null);
  assert.equal(shortenError("[Compiler Error] a.txt:2:1: include 'b' -> [Compiler Error] b.txt:3:1: ups"), "b.txt:3:1: ups");
});

test("only warnings about the code itself are listed, those of included files are counted", async () => {
  const files = {
    "my/lib.txt": '@persist Saved\n#include "my/deep"\nfunction foo(A) {}\n\nGlobal = 1',
    "my/deep.txt": "if (1) {\n  local B = 1\n}"
  };
  const code = '@persist Mine\n#include "my/lib"\nlocal C = 1';
  const { warnings } = await createProgram(code, createCoreRegistry(), { entryFile: "main.txt", loadInclude: async (path) => files[path] });
  const list = listWarnings(warnings), texts = list.map(({ text }) => text).sort();
  assert.match(texts[1], /^Line 2, Col 1: include 'my\/lib' has \d warning\(s\)\.$/);
  texts.splice(1, 1);
  assert.deepEqual(texts, ["Line 1, Col 10: Unused variable: Mine", "Line 3, Col 7: Unused variable: C"]);
  assert.deepEqual(list.find(({ text }) => text.endsWith(": C")).place, { file: "", line: 3, column: 7 });
  assert.deepEqual(listWarnings([{ message: "somewhere", trace: undefined }]), [{ text: "somewhere", place: null }]);
});
