#!/usr/bin/env node
// Runs every test against the built sites, one process per suite, at the same time:
//   the storefront's agent tests, in the built kit every exported storefront ships
//   the Studio's unit tests and agent network tests
// Run `npm run build` first (`npm test` does).
import { spawn } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const KIT = join(ROOT, "dist/studio/kit");
if (!existsSync(join(KIT, "storefront.network.json"))) {
  console.error("dist/studio/kit is missing. Run `npm run build` first.");
  process.exit(1);
}

function run(file, cwd) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--test", file], { cwd });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.on("close", (code) => {
      console.log(`\n== ${file}\n${output}`);
      resolve(code === 0);
    });
  });
}

const KIT_TESTS = join(KIT, "tests");
cpSync(join(ROOT, "src/storefront/tests"), KIT_TESTS, { recursive: true });
let results;
try {
  results = await Promise.all([
    run("tests/storefront.test.mjs", KIT),
    run("tests/studio-unit.test.mjs", ROOT),
    run("tests/studio-network.test.mjs", ROOT),
  ]);
} finally {
  // The kit is published, so the tests must not stay in it.
  rmSync(KIT_TESTS, { recursive: true, force: true });
}
process.exit(results.every(Boolean) ? 0 : 1);
