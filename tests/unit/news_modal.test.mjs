// What the window "What's New" gets out of CHANGELOG.md.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getUnseenNews, parseNews } from "../../js/ui/common/news_modal.js";

test("the changelog is split into versions, the title of the file is left out", () => {
  const news = parseNews("# Changelog\r\n\r\n## v1.1.0 - Blue\r\n\r\n- One\r\n### More\r\n- Two\r\n\r\n## 1.0.0\r\nFirst\r\n");
  assert.deepEqual(news, [
    { version: "1.1.0", title: "v1.1.0 - Blue", text: "- One\n### More\n- Two" },
    { version: "1.0.0", title: "1.0.0", text: "First" }
  ]);
  assert.deepEqual(parseNews("nothing"), []);
  assert.ok(parseNews(readFileSync(new URL("../../CHANGELOG.md", import.meta.url), "utf8")).length);
});

test("only versions after the one that the visitor knows are news", () => {
  const news = parseNews("## 3\n## 2\n## 1\n"), getVersions = (seen) => getUnseenNews(news, seen).map(({ version }) => version);
  assert.deepEqual(getVersions("1"), ["3", "2"]);
  assert.deepEqual(getVersions("3"), []);
  assert.deepEqual(getVersions("0.5"), ["3"]);
  assert.deepEqual(getUnseenNews([], "1"), []);
});
