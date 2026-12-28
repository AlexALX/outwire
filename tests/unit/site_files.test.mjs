// Codes of the site: a built site has all of them in one file, the dev server has only single ones.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSiteFiles } from "../../js/ui/editor/files/site_files.js";
import { packCodes } from "../../scripts/manifests.mjs";

const PACK = "./samples/expression2/codes.json";

/** @param {Record<string, string>} files what the server has */
function serve(t, files) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    requests.push(url);
    return url in files ? new Response(files[url]) : new Response("", { status: 404 });
  });
  return requests;
}

test("all codes come with one request, but only when the first one is needed", async (t) => {
  const requests = serve(t, { [PACK]: JSON.stringify({ "a.txt": "A", "pc/b c.txt": "" }), "./samples/expression2/new.txt": "N" });
  const site = createSiteFiles({ packUrl: PACK });
  assert.deepEqual(requests, []);
  assert.deepEqual(await Promise.all([site.loadFile("a.txt"), site.loadFile("pc/b c.txt")]), ["A", ""]);
  assert.deepEqual(requests, [PACK]);
  assert.equal(await site.loadFile("new.txt"), "N");
  assert.equal(await site.loadFile("constructor"), null);
});

test("without the file with all codes they are loaded one by one", async (t) => {
  const requests = serve(t, { "./samples/expression2/pc/b%20c.txt": "B", "./samples/expression2/bad.json": "no JSON" });
  assert.equal(await createSiteFiles().loadFile("pc/b c.txt"), "B");
  assert.equal(await createSiteFiles().loadFile("x.txt"), null);
  assert.ok(!requests.includes(PACK));

  t.mock.method(console, "warn", () => {});
  assert.equal(await createSiteFiles({ packUrl: PACK }).loadFile("pc/b c.txt"), "B");
  assert.equal(await createSiteFiles({ packUrl: "./samples/expression2/bad.json" }).loadFile("pc/b c.txt"), "B");
});

test("the file with all codes has them by their paths, as a page would get them", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "codes-"));
  t.after(() => rm(root, { recursive: true }));
  await mkdir(join(root, "samples/expression2/pc"), { recursive: true });
  await writeFile(join(root, "samples/expression2/pc/a.txt"), "\uFEFF@name A\r\n");
  await writeFile(join(root, "samples/expression2/manifest.json"), "[]");
  assert.deepEqual(await packCodes(root), { "pc/a.txt": "@name A\r\n" });
});
