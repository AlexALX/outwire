// Writes the manifests of the project as files. serve.js and "npm run build" do not need them,
// only another web server does, if the project is opened through it as it is.
//   node scripts/build_manifests.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { makeManifest, MANIFESTS } from "./manifests.mjs";

const root = join(import.meta.dirname, "..");

for (const path of MANIFESTS) {
  const manifest = await makeManifest(root, path);
  if (manifest) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), `${JSON.stringify(manifest, null, 2)}\n`);
  }
  console.log(manifest ? `Wrote ${path}` : `Skipped ${path}, there is no such folder`);
}
