// Puts dist/, or another folder with a site, on GitHub Pages: the branch gh-pages of the given repository becomes one commit
// with the site, whatever was in it before is replaced. Other branches are not touched.
//   npm run deploy https://github.com/<user>/<repository>.git
//   node scripts/deploy_pages.mjs <address> <folder>
// The name of a remote of this repository will do too, e.g. origin.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";

const BRANCH = "gh-pages";

const [target, folder = "dist"] = process.argv.slice(2);
const root = join(import.meta.dirname, "..");
const dist = join(root, folder);
const gitDir = join(dist, ".git");

if (!target) {
  console.error("Where to? npm run deploy https://github.com/<user>/<repository>.git");
  process.exit(1);
}
if (!existsSync(join(dist, "index.html"))) {
  console.error(`There is no site in ${folder}/, make it first: npm run build`);
  process.exit(1);
}

const remote = spawnSync("git", ["-C", root, "remote", "get-url", target], { encoding: "utf8" });
const address = remote.status === 0 ? remote.stdout.trim() : target;

// The site gets a temporary repository of its own. autocrlf would damage discs and other
// binary files that are called .txt.
function git(...args) {
  const options = [`--git-dir=${gitDir}`, `--work-tree=${dist}`, "-c", "core.autocrlf=false"];
  execFileSync("git", [...options, ...args], { cwd: dist, stdio: "inherit" });
}

const removeGitDir = () => rmSync(gitDir, { recursive: true, force: true });
removeGitDir();
try {
  git("init", "--quiet", `--initial-branch=${BRANCH}`);
  git("add", "--all", "--force");
  git("commit", "--quiet", "--message", "Deploy");
  git("push", "--force", address, BRANCH);
  console.log(`The site is in the branch ${BRANCH} of ${address}`);
} catch {
  // git has already told what is wrong
  console.error("The site was not deployed.");
  process.exitCode = 1;
} finally {
  removeGitDir();
}
