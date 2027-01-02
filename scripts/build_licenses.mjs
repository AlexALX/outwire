// The licenses for the builds for other projects, see vite.config.e2.js and vite.config.starfall.js: only those of the parts that are in them.
// The list of parts is licenses/README.md, whose second column has their paths. The site takes all of them, as it has all parts.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const getPaths = (row) => Array.from(row.split("|")[2].matchAll(/`([^`]+)`/g), ([, path]) => path);
const getTexts = (row) => Array.from(row.split("|")[4].matchAll(/\]\(([^)/]+\.txt)\)/g), ([, name]) => name);

/**
 * @param {string} readme licenses/README.md
 * @param {string[]} files that are in the build, relative to the project
 * @returns {{ readme: string, texts: string[] }} the same list with the parts of these files only, and the files with their licenses
 */
export function pickLicenses(readme, files) {
  const texts = new Set();
  let isList = false;
  const lines = readme.split(/\r?\n/).filter((line) => {
    if (!line.startsWith("|")) return true;
    if (/^\| -/.test(line)) return (isList = true);
    if (!isList) return true; // the names of the columns
    if (!getPaths(line).some((path) => files.some((file) => (path.endsWith("/") ? file.startsWith(path) : file === path)))) return false;
    for (const name of getTexts(line)) texts.add(name);
    return true;
  });
  return { readme: lines.join("\n"), texts: [...texts] };
}

/** Puts LICENSE and licenses/ beside a build. @param {string} root the project @param {string} dir @param {object} bundle what writeBundle() of a plugin gets */
export async function copyLicenses(root, dir, bundle) {
  const start = `${root.replaceAll("\\", "/")}/`;
  const files = Object.values(bundle).flatMap(({ modules }) => Object.keys(modules ?? {})).map((id) => id.replaceAll("\\", "/").replace(start, ""));
  const { readme, texts } = pickLicenses(await readFile(join(root, "licenses/README.md"), "utf8"), files);
  if (!texts.length) throw new Error("No part of licenses/README.md is in this build, its paths are wrong");
  await mkdir(join(dir, "licenses"), { recursive: true });
  await writeFile(join(dir, "licenses/README.md"), readme);
  for (const name of texts) await cp(join(root, "licenses", name), join(dir, "licenses", name));
  await cp(join(root, "LICENSE"), join(dir, "LICENSE"));
}
