// The window about a page and the project, and the titles of the pages.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { drawAbout, formatVersion, PAGES, PROJECT } from "../../js/ui/common/about_modal.js";

const FILES = { editor: "editor.html", nodes: "nodes.html", tests: "tests.html" };

test("every page has its name in the title, and in the toolbar as a button for the window", () => {
  for (const [id, file] of Object.entries(FILES)) {
    const html = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    const { title, icon } = PAGES[id];
    assert.ok(html.includes(`<title>${title} - ${PROJECT.name}</title>`), file);
    assert.match(html, new RegExp(`<button [^>]*data-about[^>]*><i data-icon="${icon}"></i><b>${title}</b></button>`), file);
  }
});

test("the window has the page, the disclaimer and the originals, and no links without an address", () => {
  for (const id of Object.keys(PAGES)) {
    const html = drawAbout(id);
    assert.ok(html.includes(PAGES[id].text) && html.includes(PROJECT.disclaimer) && html.includes(PROJECT.limits));
    assert.ok(!html.includes("undefined"));
    const links = [...html.matchAll(/<a href="([^"]*)"/g)].map((match) => match[1]);
    assert.deepEqual(links, [...PROJECT.links, PROJECT.author, PROJECT.purpose, ...PROJECT.originals].map(({ href }) => href).filter(Boolean));
    assert.ok(links.includes("https://github.com/wiremod/wire") && links.includes("https://github.com/wiremod/advdupe2"));
  }
});

test("the version is the first line of ver.txt, also as Notepad saves it", () => {
  assert.equal(formatVersion("1.2.0\n"), "v1.2.0");
  assert.equal(formatVersion("\uFEFF1.2.0 beta\r\nnotes"), "v1.2.0 beta");
  assert.equal(formatVersion("v2"), "v2");
  assert.equal(formatVersion(" \n"), "");
  assert.notEqual(formatVersion(readFileSync(new URL("../../ver.txt", import.meta.url), "utf8")), "");
});
