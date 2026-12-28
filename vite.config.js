// Builds the site for a static host such as GitHub Pages into dist/: npm run build.
// Only the build needs Vite, the project itself runs without it, see serve.js.
import { existsSync } from "node:fs";
import { cp, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { defineConfig } from "vite";
import { makeManifest, MANIFESTS, packCodes } from "./scripts/manifests.mjs";

const ROOT = import.meta.dirname;

// What the pages load while they run: Vite does not see it, so it is copied as it is
const CONTENT = ["samples", "external/sound", "tests/expression2", "external/tests"];
// The licenses have to go with every copy, and the build leaves out the comments with authors
const LICENSES = ["LICENSE", "licenses"];
// The version of the project and what is new in it, which the pages show
const VERSION = ["ver.txt", "CHANGELOG.md"];
// The picture that messengers show for a link to the site: they need its whole address, so it has to keep its name
const PREVIEW = "preview.png";
// All E2 codes of samples/expression2/ in one file: a chip of ALX PC needs a hundred of them, one after another
const CODES = "samples/expression2/codes.json";
// Examples that are only for the development
const SKIPPED = join(ROOT, "samples/expression2/test");

function copyContent() {
  return {
    name: "copy-content",
    // The pages ask for the file only if this is there, see js/ui/editor/files/site_files.js
    transformIndexHtml: () => [{ tag: "meta", attrs: { name: "e2js-codes", content: `./${CODES}` }, injectTo: "head" }],
    async writeBundle({ dir }) {
      for (const folder of CONTENT) {
        if (existsSync(join(ROOT, folder))) {
          await cp(join(ROOT, folder), join(dir, folder), {
            recursive: true,
            dereference: true, // a folder can be a link to another project
            filter: (source) => source !== SKIPPED && !source.endsWith(".zip") // archives are only leftovers of tests by hand
          });
        } else {
          this.warn(`There is no folder ${folder}/, the site will be without its files.`);
        }
      }

      // Lists of what was copied, no matter how old the manifests of the project are
      for (const path of MANIFESTS.filter((item) => CONTENT.some((folder) => item.startsWith(`${folder}/`)))) {
        const manifest = await makeManifest(dir, path);
        if (manifest) await writeFile(join(dir, path), JSON.stringify(manifest));
        else this.warn(`There is no folder ${dirname(path)}/, "npm run fetch" brings it. The site will be without it.`);
      }

      await writeFile(join(dir, CODES), JSON.stringify(await packCodes(dir)));

      for (const item of [...LICENSES, ...VERSION, PREVIEW]) await cp(join(ROOT, item), join(dir, item), { recursive: true });

      // Without this file GitHub Pages processes the site with Jekyll, which leaves files out
      await writeFile(join(dir, ".nojekyll"), "");
    }
  };
}

export default defineConfig({
  root: ROOT,
  base: "./", // the site works in any folder, e.g. https://name.github.io/repository/
  appType: "mpa", // "npm run preview" answers 404 for a missing file, as a static host does
  publicDir: false,
  plugins: [copyContent()],
  worker: { format: "es" },
  build: {
    rolldownOptions: {
      input: ["index.html", "editor.html", "nodes.html", "tests.html"],
      output: { keepNames: true } // the editor page shows names of classes
    }
  }
});
