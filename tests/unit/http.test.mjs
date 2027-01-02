import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { createChip } from "../../js/expression2/chip/chip.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createRequestAnswers, describeAddress } from "../../js/ui/common/web_request_modal.js";
import { sendHttpRequest, withFailureReport } from "../../js/platform/http.js";

const toBytes = (text) => new TextEncoder().encode(text);

const FILE_URL = "http://site.test/file.txt";
const EVENTS = `@persist Log:string Clk
if (first()) { httpRequest("${FILE_URL}") }
if (httpClk()) { Clk++ Log = httpData() + "|" + httpSuccess() + "|" + httpRequestUrl() }
event httpLoaded(Body:string, Size:number, Url:string) { Log = "loaded|" + Body + "|" + Size + "|" + Url }
event httpErrored(Error:string, Url:string) { Log = "errored|" + Error + "|" + Url }`;

async function runChip(code, http) {
  const chip = await createChip(code, createCoreRegistry({ http }));
  await wait(10);
  return chip;
}

test("an answer comes to event httpLoaded", async () => {
  const { vars: env } = await runChip(EVENTS, async () => toBytes("data"));
  assert.equal(env.Log, `loaded|data|4|${FILE_URL}`);
  assert.equal(env.Clk, 0);
});

test("an answer has a character for each byte, so binary files stay as they are", async () => {
  const bytes = Uint8Array.from({ length: 70000 }, (_, i) => i % 256);
  const { vars: env } = await runChip(`@persist Data:string Bytes
if (first()) { httpRequest("${FILE_URL}") }
event httpLoaded(Body:string, Size:number, Url:string) { Data = Body Bytes = Size }`, async () => bytes);
  assert.equal(env.Bytes, bytes.length);
  assert.deepEqual(Uint8Array.from(env.Data, (char) => char.charCodeAt(0)), bytes);
});

test("the browser gives an answer with an error code too, as the game does", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("no such page", { status: 404 }));
  const { vars: env } = await runChip(EVENTS, sendHttpRequest);
  assert.equal(env.Log, `loaded|no such page|12|${FILE_URL}`);
});

/** A browser on a page of this address. @param {(options: object) => Promise<Response>} answer */
function mockBrowser(t, { page = "https://page.test/nodes.html", onLine = true, answer }) {
  const sent = [];
  const define = (name, value) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => (old ? Object.defineProperty(globalThis, name, old) : Reflect.deleteProperty(globalThis, name)));
  };
  define("location", new URL(page));
  define("navigator", { onLine });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    sent.push([options.method ?? "GET", options.mode ?? "cors"]);
    return answer(options);
  });
  return sent;
}
const fail = async () => { throw new TypeError("Failed to fetch"); };

test("a site that forbids requests of other sites is told from one that is not there", async (t) => {
  const sent = mockBrowser(t, { answer: ({ mode }) => (mode === "no-cors" ? new Response() : fail()) });
  await assert.rejects(sendHttpRequest("https://site.test/a", { method: "POST" }), /^Error: site\.test does not allow requests from other sites \(CORS\)/);
  assert.deepEqual(sent, [["POST", "cors"], ["HEAD", "no-cors"]], "nothing is sent twice");
  mockBrowser(t, { answer: fail });
  await assert.rejects(sendHttpRequest("https://site.test/a"), /^Error: Connection error: no answer from site\.test/);
  mockBrowser(t, { answer: fail, onLine: false });
  await assert.rejects(sendHttpRequest("https://site.test/a"), /no connection to the Internet/);
});

test("nothing else is sent if the reason is known without it", async (t) => {
  const cases = [["http://site.test/a", /"http:\/\/" from this page, try "https:\/\/site\.test"/], ["https://page.test/a", /no answer from page\.test/]];
  for (const [url, message] of cases) {
    const sent = mockBrowser(t, { answer: fail });
    await assert.rejects(sendHttpRequest(url), message);
    assert.equal(sent.length, 1, url);
  }
  const controller = new AbortController(), sent = mockBrowser(t, { answer: async () => { controller.abort(new Error("late")); throw controller.signal.reason; } });
  await assert.rejects(sendHttpRequest("https://site.test/a", { signal: controller.signal }), /late/);
  assert.equal(sent.length, 1);
});

test("chips only reach sites, and without cookies", async (t) => {
  const options = [];
  const sent = mockBrowser(t, { answer: async (request) => { options.push(request); return new Response("ok"); } });
  for (const url of ["ftp://site.test", "blob:https://page.test/1", "data:text/plain,a", "file:///C:/a.txt", "javascript:alert(1)"]) {
    await assert.rejects(sendHttpRequest(url), /Only "http:\/\/" and "https:\/\/" are supported/, url);
  }
  assert.equal(sent.length, 0);
  await sendHttpRequest("https://site.test/a");
  assert.equal(options[0].credentials, "omit");
});

test("the user hears of a failure too", async () => {
  const lines = [];
  await assert.rejects(withFailureReport(fail, (text) => lines.push(text))(FILE_URL), /Failed to fetch/);
  assert.deepEqual(lines, [`Web request failed: Failed to fetch (${FILE_URL})`]);
});

test("without a way to send requests they come to event httpErrored", async () => {
  const { vars: env } = await runChip(EVENTS);
  assert.equal(env.Log, `errored|HTTP requests are not available|${FILE_URL}`);
});

test("a request without an answer comes to event httpErrored", async () => {
  const { vars: env } = await runChip(EVENTS, async () => { throw new TypeError("Failed to fetch"); });
  assert.equal(env.Log, `errored|Failed to fetch|${FILE_URL}`);
});

test("after runOnHTTP(1) the main code runs with httpClk() instead of the event", async () => {
  const { vars: env } = await runChip(`${EVENTS}\nif (first()) { runOnHTTP(1) }`, async () => toBytes("data"));
  assert.equal(env.Log, `data|1|${FILE_URL}`);
  assert.equal(env.Clk, 1);
});

test("an error in the event stops the chip and does not send httpErrored", async () => {
  const chip = await runChip(`@strict
@persist Errored
if (first()) { httpRequest("${FILE_URL}") }
event httpLoaded(Body:string, Size:number, Url:string) { error("broken") }
event httpErrored(Error:string, Url:string) { Errored = 1 }`, async () => toBytes("data"));
  assert.equal(chip.entity.error, true);
  assert.equal(chip.vars.Errored, 0);
});

test("an answer for a removed chip is dropped", async () => {
  let answer;
  const chip = await runChip(EVENTS, () => new Promise((resolve) => { answer = resolve; }));
  chip.stop();
  answer(toBytes("late"));
  await wait(10);
  assert.equal(chip.vars.Log, "");
});

test("a request is sent when the user allows it, however long that takes", async () => {
  const asked = [];
  const sent = [];
  let answer;
  const registry = createCoreRegistry({
    timeoutSec: 0.05,
    http: async (url) => { sent.push(url); return toBytes("data"); },
    confirmHttpRequest: (request) => new Promise((resolve) => { asked.push(request); answer = resolve; })
  });
  const chip = await createChip(`@inputs Check\n@outputs Can\n${EVENTS}\nif (~Check) { Can = httpCanRequest() }`, registry, { id: "http" });
  chip.vars.Can = 1;
  await wait(100);
  chip.ports.setInput("Check", 1);
  assert.deepEqual([asked, sent], [[{ url: FILE_URL, chipId: "http", source: chip.program.source }], []]);
  assert.deepEqual([chip.vars.Can, chip.vars.Log], [0, ""]);

  answer(true);
  await wait(10);
  assert.deepEqual([sent, chip.vars.Log], [[FILE_URL], `loaded|data|4|${FILE_URL}`]);
});

test("a blocked request is not sent and comes to event httpErrored", async () => {
  const sent = [];
  const registry = createCoreRegistry({
    http: async (url) => { sent.push(url); return toBytes("data"); },
    confirmHttpRequest: async () => false
  });
  const { vars: env } = await createChip(EVENTS, registry);
  await wait(10);
  assert.deepEqual([sent, env.Log], [[], `errored|Not allowed by the user|${FILE_URL}`]);
});

test("an answer for all requests of a chip is only for its code", () => {
  const answers = createRequestAnswers();
  const ask = (code, includeFiles = {}, chipId = "a") => answers.get({ chipId, source: { code, includeFiles } });
  answers.set({ chipId: "a", source: { code: "1", includeFiles: { x: "X" } } }, true);
  answers.set({ chipId: "b", source: { code: "2", includeFiles: {} } }, false);
  assert.deepEqual([ask("1", { x: "X" }), ask("2", {}, "b")], [true, false]);
  assert.deepEqual([ask("2"), ask("1"), ask("1", { x: "Y" }), ask("1", { x: "X" }, "b"), ask("1", {}, "c")], Array(5).fill(undefined));

  answers.set({ chipId: "page" }, true); // the page forgets it by itself
  assert.equal(answers.get({ chipId: "page" }), true);
  answers.forget("page");
  assert.equal(answers.get({ chipId: "page" }), undefined);
  answers.forgetAll();
  assert.equal(ask("1", { x: "X" }), undefined);
});

test("the window shows where a request really goes", () => {
  const page = "https://page.test/nodes.html";
  const site = (url) => describeAddress(url, page).site;
  assert.equal(site(FILE_URL), "site.test");
  assert.equal(site("http://good.test@bad.test:81/?a=1"), "bad.test:81");
  assert.equal(site("//bad.test/x"), "bad.test");
  assert.deepEqual(describeAddress("a b.txt", page), { site: "page.test", address: "https://page.test/a%20b.txt" });
  assert.deepEqual(describeAddress("http://", page), { site: "", address: "http://" });
});
