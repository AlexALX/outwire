// Builds the editor for Starfall code for other projects into dist_starfall/: npm run build:starfall. starfall_editor.js is js/starfall_editor.js, with its
// options in starfall_editor_completion.js and starfall_editor_helper.js. vite.config.e2.js does the same for E2, and vite.config.js is the one of the site.
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { defineConfig } from "vite";
import { copyLicenses } from "./scripts/build_licenses.mjs";
import { makeHelperStyles } from "./scripts/helper_styles.mjs";

const ROOT = import.meta.dirname;
const readStyles = (...names) => names.map((name) => readFileSync(join(ROOT, "css", name), "utf8").replace(/\r\n/g, "\n").trim()).join("\n\n") + "\n";

const BANNER = `/*!
 * An editor for the code of Starfall chips
 * Copyright (c) 2026 AlexALX, CC BY-NC-SA 4.0: https://creativecommons.org/licenses/by-nc-sa/4.0/
 * Its colors, names and descriptions are from StarfallEx (BSD 3-Clause). See LICENSE and licenses/, they belong to this file.
 */`;

export default defineConfig({
  root: ROOT,
  publicDir: false,
  plugins: [{
    name: "copy-files",
    async writeBundle({ dir }, bundle) {
      await writeFile(join(dir, "starfall_editor.css"), readStyles("expression2/e2_editor.css", "starfall/starfall_editor.css"));
      await writeFile(join(dir, "starfall_editor_completion.css"), readStyles("expression2/e2_editor_completion.css"));
      await writeFile(join(dir, "starfall_editor_helper.css"), makeHelperStyles(ROOT));
      await copyLicenses(ROOT, dir, bundle);
    }
  }],
  build: {
    outDir: "dist_starfall",
    minify: false, // so errors show readable places
    lib: {
      entry: {
        starfall_editor: "js/starfall_editor.js",
        starfall_editor_completion: "js/starfall_editor_completion.js",
        starfall_editor_helper: "js/starfall_editor_helper.js"
      },
      formats: ["es"],
      fileName: (_, name) => `${name}.js`
    },
    rolldownOptions: {
      output: {
        banner: BANNER,
        // Without a hash: whoever copies the files again replaces the old ones
        chunkFileNames: "starfall_editor_[name].js",
        codeSplitting: {
          groups: [ // what the editor and its options share, and what only the options do
            { name: "common", test: /[\\/]ui[\\/](?:common[\\/]|editor[\\/](?:field[\\/]|starfall[\\/]include_files))/, minShareCount: 2, priority: 1 },
            { name: "reference", test: /[\\/]ui[\\/]editor[\\/]starfall[\\/](?!starfall_docs)/, minShareCount: 2 }
          ]
        }
      }
    }
  }
});
