// js/ui/editor/files/site_files.js
// The E2 files that came with the site. A chip of ALX PC includes a hundred of them, and one is only known after the one before it
// is read, so a built site has them in one file, see packed_files.js.

import { createPackedFiles } from "../../common/packed_files.js";

/** @returns {{ loadFile: (path: string) => Promise<string|null>, loadList: () => Promise<object[]> }} for CodeFiles */
export function createSiteFiles(options) {
  const files = createPackedFiles("samples/expression2/", options);
  return {
    loadFile: files.loadFile,

    async loadList() {
      const list = await files.loadList();
      if (!list) throw new Error("There is no list of files");
      return list;
    }
  };
}
