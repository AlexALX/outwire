// Builds E2 for other projects into dist_e2/: npm run build:e2. There e2.js is js/index.js with all that it
// imports, and e2_editor.js is js/editor.js, with its options in e2_editor_completion.js and e2_editor_helper.js. They work the same.
// vite.config.js is the one of the site.
import { cp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { defineConfig } from "vite";
import { makeHelperStyles } from "./scripts/helper_styles.mjs";

const ROOT = import.meta.dirname;

const BANNER = `/*!
 * Expression 2 of Wiremod in JavaScript
 * Copyright (c) 2026 AlexALX, CC BY-NC-SA 4.0: https://creativecommons.org/licenses/by-nc-sa/4.0/
 * Parts of it are ports of Wiremod (Apache License 2.0). See LICENSE and licenses/, they belong to this file.
 */`;

export default defineConfig({
  root: ROOT,
  publicDir: false,
  plugins: [{
    name: "copy-files",
    async writeBundle({ dir }) {
      for (const name of ["e2_editor.css", "e2_editor_completion.css"]) await cp(join(ROOT, "css/expression2", name), join(dir, name));
      await writeFile(join(dir, "e2_editor_helper.css"), makeHelperStyles(ROOT));
      for (const item of ["LICENSE", "licenses"]) await cp(join(ROOT, item), join(dir, item), { recursive: true });
    }
  }],
  build: {
    outDir: "dist_e2",
    minify: false, // so errors show readable places
    lib: {
      entry: {
        e2: "js/index.js", e2_editor: "js/editor.js", e2_editor_completion: "js/editor_completion.js", e2_editor_helper: "js/editor_helper.js"
      },
      formats: ["es"],
      fileName: (_, name) => `${name}.js`
    },
    rolldownOptions: {
      output: {
        banner: BANNER,
        // Without a hash: whoever copies the files again replaces the old ones
        chunkFileNames: "e2_editor_[name].js",
        codeSplitting: {
          groups: [ // what the editor and its options share, and what only the options do
            { name: "common", test: /[\\/]ui[\\/](?:common[\\/]|editor[\\/](?:field[\\/]|expression2[\\/]keywords))/, minShareCount: 2, priority: 1 },
            { name: "reference", test: /[\\/]ui[\\/]editor[\\/]expression2[\\/](?!e2_docs)/, minShareCount: 2 }
          ]
        }
      }
    }
  }
});
