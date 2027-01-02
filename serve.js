// Local dev server: static files of the project. The manifests with lists of files are made
// anew for each request, the files manifest.json themselves are not used. It also runs the unit
// tests for tests.html.
//   npm run serve [port] (or: node serve.js [port])
import { existsSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { json } from "node:stream/consumers";
import { getCodesFolder, makeManifest, MANIFESTS } from "./scripts/manifests.mjs";
import { listUnitTests, runUnitTests } from "./scripts/unit_tests.mjs";

const HOST = "127.0.0.1";
const DEFAULT_PORT = 8080;
const START_PAGE = "nodes.html"; // what the address without a path shows
const UNIT_TESTS = "api/unit-tests"; // GET: the files with unit tests, POST: runs those in the body

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".bmp": "image/bmp",
  ".gif": "image/gif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".wasm": "application/wasm"
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function isInside(root, path) {
  return path === root || path.startsWith(root + sep);
}

/** Full path of what a request names, or null if it is not a plain path inside of the folder. */
function resolveInside(root, relativePath) {
  if (/[\\\0]/.test(relativePath)) return null;
  if (relativePath.split("/").some((part) => part === "." || part === "..")) return null;
  const path = resolve(root, relativePath);
  return isInside(root, path) ? path : null;
}

/** The same for e2files/, where links must not lead out of the folder either. */
async function resolveE2File(root, relativePath) {
  const path = resolveInside(root, relativePath);
  if (!path) return null;
  const [realRoot, realPath] = await Promise.all([root, path].map((item) => realpath(item).catch(() => null)));
  return realPath && isInside(realRoot, realPath) ? realPath : null;
}

/** null: there is no such file, a folder is none. */
async function getFileInfo(file) {
  const info = file && await stat(file).catch(() => null);
  return info?.isFile() ? info : null;
}

/** Path that a request names, relative to the root of the site. */
function parsePath(url) {
  try {
    const path = decodeURIComponent(new URL(url, "http://localhost").pathname.slice(1));
    if (path === "") return START_PAGE;
    return path.endsWith("/") ? `${path}index.html` : path;
  } catch {
    throw new HttpError(400, "Invalid path");
  }
}

/** Whether a page of this server sends the request. Any other site in the browser can send some here too. */
function isFromOwnPage({ headers: { host, origin } }) {
  return /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) && origin === `http://${host}`;
}

/** The files with unit tests that a request names. Only those of the project can be run. */
async function readTestFiles(req, root) {
  if (!isFromOwnPage(req)) throw new HttpError(403, "Only the test page can run unit tests");
  const names = await json(req).catch(() => null);
  const files = Array.isArray(names) ? (await listUnitTests(root)).filter((file) => names.includes(file)) : [];
  if (!files.length) throw new HttpError(400, "There are no such unit tests");
  return files;
}

/** Runs unit tests and sends each result at once, as a line with JSON. They stop when the page is closed. */
async function sendTestResults(res, root, files) {
  const stop = new AbortController();
  res.on("close", () => stop.abort());
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  for await (const result of runUnitTests(root, files, stop.signal)) {
    if (!res.destroyed) res.write(`${JSON.stringify(result)}\n`);
  }
  res.end();
}

async function respond(req, root) {
  if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(405, "Method not allowed");
  const path = parsePath(req.url);
  if (path === UNIT_TESTS) return { type: MIME_TYPES[".json"], body: JSON.stringify(await listUnitTests(root)) };
  if (MANIFESTS.includes(path)) {
    const manifest = await makeManifest(root, path);
    if (!manifest) throw new HttpError(404, "File not found");
    return { type: MIME_TYPES[".json"], body: JSON.stringify(manifest) };
  }

  const [, e2file] = path.match(/^e2files\/(.*)$/s) ?? [];
  let file = e2file === undefined ? resolveInside(root, path) : await resolveE2File(join(root, "e2files"), e2file);
  let info = await getFileInfo(file);
  if (!info && file && e2file === undefined && !extname(path)) {
    file += ".html"; // pages have an address without it too, as on GitHub Pages, also if there is a folder with this name
    info = await getFileInfo(file);
  }
  if (!info) throw new HttpError(404, "File not found");

  const headers = { "Last-Modified": info.mtime.toUTCString() };
  if (req.headers["if-modified-since"] === headers["Last-Modified"]) return { status: 304, headers };
  return { type: MIME_TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", body: await readFile(file), headers };
}

export function createServer(root = import.meta.dirname) {
  let isTesting = false;
  return createHttpServer(async (req, res) => {
    // Without this a browser decides on its own how long it uses an old copy of a file
    res.setHeader("Cache-Control", "no-cache");
    try {
      if (req.method === "POST" && parsePath(req.url) === UNIT_TESTS) {
        const files = await readTestFiles(req, root);
        if (isTesting) throw new HttpError(409, "Unit tests are already running, maybe in another tab");
        isTesting = true;
        await sendTestResults(res, root, files).finally(() => { isTesting = false; });
        return;
      }
      const { status = 200, type, body, headers } = await respond(req, root);
      if (type) res.setHeader("Content-Type", type);
      if (body !== undefined) res.setHeader("Content-Length", Buffer.byteLength(body));
      res.writeHead(status, headers).end(body);
    } catch (err) {
      const known = err instanceof HttpError;
      if (!known) console.error(err);
      if (res.headersSent) {
        res.destroy(); // the page sees that something is missing
        return;
      }
      res.writeHead(known ? err.status : 500, { "Content-Type": MIME_TYPES[".txt"] });
      res.end(known ? err.message : "Internal error, see the console of the server");
    }
  });
}

if (import.meta.main) {
  const port = Number(process.argv[2] ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`"${process.argv[2]}" is not a port. Usage: npm run serve [port]`);
    process.exit(1);
  }

  const server = createServer();
  server.on("request", (req, res) => {
    res.on("finish", () => console.log(`${new Date().toLocaleTimeString("en-GB")} ${req.method} ${req.url} ${res.statusCode}`));
  });
  server.on("error", (err) => {
    if (err.code !== "EADDRINUSE") throw err;
    console.error(`Port ${port} is already in use, choose another one: npm run serve <port>`);
    process.exitCode = 1;
  });
  server.listen(port, HOST, () => {
    const url = `http://${HOST}:${port}`;
    console.log(`Serving at ${url}`);
    console.log(`  E2 code editor:       ${url}/editor.html`);
    console.log(`  Circuit node editor:  ${url}/nodes.html`);
    console.log(`  Tests:                ${url}/tests.html`);
    if (!existsSync(getCodesFolder(import.meta.dirname, "alx_pc"))) console.log('ALX PC is not here, so its circuits and parts are not shown. "npm run fetch" brings it.');
  });
}
