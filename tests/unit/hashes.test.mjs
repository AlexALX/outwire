// Hashes of js/libs/hashes.js against those of Node.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { crc32 as crcOfNode } from "node:zlib";
import { crc32, md5, sha1, sha256 } from "../../js/libs/hashes.js";

test("hashes of any length are right", () => {
  for (const length of [0, 1, 55, 56, 63, 64, 65, 119, 1000]) {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 200) & 255);
    assert.equal(crc32(bytes), crcOfNode(bytes), `crc32 of ${length}`);
    for (const [name, hash] of Object.entries({ md5, sha1, sha256 })) {
      assert.equal(hash(bytes), createHash(name).update(bytes).digest("hex"), `${name} of ${length}`);
    }
  }
});
