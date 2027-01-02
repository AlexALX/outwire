// Builds the site for a static host such as GitHub Pages into dist/: npm run build.
// Only the build needs Vite, the project itself runs without it, see serve.js.
import { existsSync } from "node:fs";
import { cp, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { defineConfig } from "vite";
import { makeManifest, MANIFESTS, packCodes, PACKED_FOLDERS } from "./scripts/manifests.mjs";

const ROOT = import.meta.dirname;

// What the pages load while they run: Vite does not see it, so it is copied as it is
const CONTENT = ["samples", "external/sound", "tests/expression2", "external/tests"];
// Only somebody who wants Starfall chips or the original E2 has this, without it they are not on the site either
const OPTIONAL = ["external/starfallex", "external/wiremod", "external/lua51"];
// The licenses have to go with every copy, and the build leaves out the comments with authors
const LICENSES = ["LICENSE", "licenses"];
// The version of the project and what is new in it, which the pages show
const VERSION = ["ver.txt", "CHANGELOG.md"];
// The picture that messengers show for a link to the site: they need its whole address, so it has to keep its name
const PREVIEW = "preview.png";
// Vite leaves these as they are: the scripts also have to run in browsers that do not understand the others and before them, and the styles have to stay the last ones
const OLD_BROWSERS = ["js/platform/script_policy.js", "js/platform/old_browsers.js", "css/old_browsers.css"];
// The oldest browsers that the site is for, see "Browsers" in docs/build_and_tests.md
const TARGET = ["safari15.4", "ios15.4", "chrome109", "edge109", "firefox115"];
// All codes of such a folder are in one file too: a chip of ALX PC needs a hundred of them, one after another, Starfall sixty
const PACKED = PACKED_FOLDERS.filter((folder) => existsSync(join(ROOT, folder)));
// Examples that are only for the development
const SKIPPED = join(ROOT, "samples/expression2/test");

function copyContent() {
  return {
    name: "copy-content",
    // The pages ask for these files only if this is there, see js/ui/common/packed_files.js
    transformIndexHtml: () => [{ tag: "meta", attrs: { name: "e2js-packs", content: PACKED.join(" ") }, injectTo: "head" }],
    async writeBundle({ dir }) {
      for (const folder of [...CONTENT, ...OPTIONAL]) {
        if (existsSync(join(ROOT, folder))) {
          await cp(join(ROOT, folder), join(dir, folder), {
            recursive: true,
            dereference: true, // a folder can be a link to another project
            filter: (source) => source !== SKIPPED && !source.endsWith(".zip") // archives are only leftovers of tests by hand
          });
        } else if (!OPTIONAL.includes(folder)) {
          this.warn(`There is no folder ${folder}/, the site will be without its files.`);
        }
      }

      // Lists of what was copied, no matter how old the manifests of the project are
      for (const path of MANIFESTS.filter((item) => [...CONTENT, ...OPTIONAL].some((folder) => item.startsWith(`${folder}/`)))) {
        const manifest = await makeManifest(dir, path);
        if (manifest) {
          await mkdir(join(dir, dirname(path)), { recursive: true });
          await writeFile(join(dir, path), JSON.stringify(manifest));
        }
        else this.warn(`There is no folder ${dirname(path)}/, "npm run fetch" brings it. The site will be without it.`);
      }

      // After the manifests, which would list them
      for (const folder of PACKED) await writeFile(join(dir, folder, "codes.json"), JSON.stringify(await packCodes(join(dir, folder))));

      for (const item of [...LICENSES, ...VERSION, PREVIEW, ...OLD_BROWSERS]) await cp(join(ROOT, item), join(dir, item), { recursive: true });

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
    target: TARGET,
    rolldownOptions: {
      input: ["index.html", "editor.html", "nodes.html", "tests.html"],
      output: { keepNames: true } // the editor page shows names of classes
    }
  }
});
