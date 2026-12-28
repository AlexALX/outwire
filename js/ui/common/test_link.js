// js/ui/common/test_link.js
// The page of the tests opens E2 tests in the editor page: their path is in the address.

const NAME = "test";
// The editor runs what it opens, so a link can only name what is really a test
const E2_TEST_RE = /^(tests\/expression2|external\/tests)(\/[\w-][\w.-]*)+\.txt$/;

/** @param {string} path of an E2 test */
export const getTestLink = (path) => `./editor.html#${new URLSearchParams({ [NAME]: path })}`;

/** The path of the test that an address asks for, "": none. @param {string} hash of the address, with its "#" */
export function readTestLink(hash) {
  const path = new URLSearchParams(hash.slice(1)).get(NAME) ?? "";
  return E2_TEST_RE.test(path) ? path : "";
}
