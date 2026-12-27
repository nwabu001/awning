#!/usr/bin/env node
// Builds both Awning sites into dist/:
//   dist/studio  Awning Studio, Main Street and the guide (network "awning"), plus the
//                storefront kit the Studio exports from (kit/).
//   dist/stores  The sample storefronts, one folder per store (network "storefront").
//
// Environment (see .env.example):
//   AWNING_ORIGIN  where dist/studio is served   (default http://127.0.0.1:8080)
//   STORES_ORIGIN  where dist/stores is served   (default http://localhost:8081)
//   REPO_URL       the public GitHub repository  (optional)
//
// Usage: node tools/build.mjs [--check]
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { patchManifest, patchPage, monogramIcon } from "../src/studio/js/exporter.js";
import { directoryEntry } from "../src/studio/js/main-street.js";
import { normalizeStore, SCHEMA } from "../src/storefront/store-core.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKILL = join(ROOT, "vendor/agentify-website");
const DIST = join(ROOT, "dist");
const CHECK = process.argv.includes("--check");

const clean = (url, name) => {
  const value = String(url || "").trim().replace(/\/+$/, "");
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} must be an origin such as https://awning.example (got "${url}").`);
  }
  if (parsed.pathname !== "/" || parsed.search || parsed.hash) {
    throw new Error(`${name} must be an origin only, with no path (got "${url}").`);
  }
  return parsed.origin;
};

const AWNING_ORIGIN = clean(process.env.AWNING_ORIGIN || "http://127.0.0.1:8080", "AWNING_ORIGIN");
const STORES_ORIGIN = clean(process.env.STORES_ORIGIN || "http://localhost:8081", "STORES_ORIGIN");
const REPO_URL = (process.env.REPO_URL || "").trim().replace(/\/+$/, "");
if (AWNING_ORIGIN === STORES_ORIGIN) {
  throw new Error("AWNING_ORIGIN and STORES_ORIGIN must differ: the stores are partner sites on their own origin.");
}

const SHARED = join(ROOT, "src/shared");
const TEST_DIRS = new Set(["tests", "node_modules"]);

function copyDir(from, to, skip = TEST_DIRS) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    if (skip.has(name)) continue;
    cpSync(join(from, name), join(to, name), { recursive: true });
  }
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...listFiles(path, base));
    else out.push(relative(base, path).split("\\").join("/"));
  }
  return out;
}

function buildNetwork(dir, hocon) {
  const args = [join(SKILL, "scripts/build_network.mjs"), join(dir, hocon), "--manifest", join(dir, "agent-manifest.json")];
  const run = (extra) => execFileSync(process.execPath, [...args, ...extra], { cwd: dir, encoding: "utf8" });
  const output = run([]);
  if (process.env.VERBOSE) process.stdout.write(output);
  if (CHECK) {
    // --check reads the files the build just wrote and fails on any problem.
    const checked = run(["--check"]);
    const warnings = checked.split("\n").filter((line) => line.startsWith("WARNING"));
    console.log(`checked ${relative(ROOT, dir)}: ${warnings.length ? warnings.length + " warning(s)" : "OK"}`);
    for (const line of warnings) console.log(`  ${line}`);
  }
}

function headers(network, extra = "") {
  const lines = [];
  for (const path of ["agent-manifest.json", `${network}.network.json`, "links.json", "agent-mcp.json", ".well-known/nsdeploy.json", ".well-known/nsdeploy-agent.json", "directory.json", "bridge/agent-manifest.json"]) {
    lines.push(`/${extra}${path}`, "  Access-Control-Allow-Origin: *");
  }
  lines.push(`/${extra}runtime/sandbox-worker.js`, "  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'");
  return lines.join("\n") + "\n";
}

/**
 * Build one storefront folder: the generic storefront, the store's own store.json, and
 * its manifest, page title and icon named after the business.
 */
function buildStorefront(dir, record) {
  copyDir(join(ROOT, "src/storefront"), dir);
  cpSync(join(SHARED, "base.css"), join(dir, "base.css"));
  cpSync(join(SHARED, "fonts"), join(dir, "fonts"), { recursive: true });
  cpSync(join(SKILL, "runtime"), join(dir, "runtime"), { recursive: true });
  writeFileSync(join(dir, "store.json"), JSON.stringify(record, null, 2) + "\n");
  const manifest = JSON.parse(readFileSync(join(dir, "agent-manifest.json"), "utf8"));
  writeFileSync(join(dir, "agent-manifest.json"), JSON.stringify(patchManifest(manifest, record), null, 2) + "\n");
  let page = patchPage(readFileSync(join(dir, "index.html"), "utf8"), record);
  if (REPO_URL) page = page.replaceAll('href="https://github.com/"', `href="${REPO_URL}"`);
  writeFileSync(join(dir, "index.html"), page);
  writeFileSync(join(dir, "favicon.svg"), monogramIcon(record));
  writeFileSync(join(dir, "_headers"), headers("storefront"));
  buildNetwork(dir, "storefront.hocon");
}

function storeRecords() {
  const dir = join(ROOT, "content/stores");
  const order = ["mama-titi-kitchen", "adeola-atelier", "kofi-cycles", "bloom-and-basket", "iya-bisi-fresh-farm", "glow-by-zainab"];
  const names = readdirSync(dir).filter((n) => n.endsWith(".json")).map((n) => n.replace(/\.json$/, ""));
  names.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  return names.map((slug) => {
    const record = { ...normalizeStore(JSON.parse(readFileSync(join(dir, `${slug}.json`), "utf8"))), schema: SCHEMA };
    if (record.slug !== slug) throw new Error(`content/stores/${slug}.json has slug "${record.slug}".`);
    return record;
  });
}

function main() {
  rmSync(DIST, { recursive: true, force: true });
  const stores = storeRecords();

  // ---- Site B: the sample storefronts ----
  const storesDir = join(DIST, "stores");
  mkdirSync(storesDir, { recursive: true });
  let storesHeaders = "";
  for (const record of stores) {
    buildStorefront(join(storesDir, record.slug), record);
    storesHeaders += headers("storefront", `${record.slug}/`);
  }
  writeFileSync(join(storesDir, "_headers"), storesHeaders);
  writeFileSync(join(storesDir, "index.html"), storesIndex(stores));
  cpSync(join(SHARED, "app-icon.svg"), join(storesDir, "favicon.svg"));

  // ---- Site A: Awning ----
  const studio = join(DIST, "studio");
  copyDir(join(ROOT, "src/studio"), studio);
  for (const name of ["base.css", "logo-mark.svg", "app-icon.svg"]) cpSync(join(SHARED, name), join(studio, name));
  cpSync(join(SHARED, "fonts"), join(studio, "fonts"), { recursive: true });
  cpSync(join(ROOT, "src/storefront/store-core.js"), join(studio, "js/store-core.js"));
  cpSync(join(SKILL, "runtime"), join(studio, "runtime"), { recursive: true });
  for (const name of ["awning.hocon", "agent-manifest.json"]) {
    const path = join(studio, name);
    writeFileSync(path, readFileSync(path, "utf8").replaceAll("__STORES_ORIGIN__", STORES_ORIGIN));
  }
  const directory = {
    name: "Main Street",
    description: "Awning's directory of open agentic storefronts. Each entry's network is a conforming agent network that any agent site may call.",
    repo: REPO_URL || null,
    updated: new Date().toISOString().slice(0, 10),
    stores: stores.map((record) => directoryEntry(record, `${STORES_ORIGIN}/${record.slug}/`)),
  };
  writeFileSync(join(studio, "directory.json"), JSON.stringify(directory, null, 2) + "\n");
  let html = readFileSync(join(studio, "index.html"), "utf8");
  html = html.replace('content="og-image.png"', `content="${AWNING_ORIGIN}/og-image.png"`);
  if (REPO_URL) html = html.replaceAll('href="https://github.com/"', `href="${REPO_URL}"`);
  writeFileSync(join(studio, "index.html"), html);
  writeFileSync(join(studio, "_headers"), headers("awning") + "/kit/*\n  Access-Control-Allow-Origin: *\n");

  // The kit: a complete storefront the Studio previews and exports.
  const kit = join(studio, "kit");
  const sample = stores.find((s) => s.slug === "mama-titi-kitchen") || stores[0];
  buildStorefront(kit, { ...sample });
  writeFileSync(join(kit, "files.json"), JSON.stringify({ files: listFiles(kit).filter((f) => f !== "files.json") }, null, 2) + "\n");

  buildNetwork(studio, "awning.hocon");

  console.log(`Built ${stores.length} storefronts and Awning into dist/`);
  console.log(`  studio  -> ${AWNING_ORIGIN}   (dist/studio)`);
  console.log(`  stores  -> ${STORES_ORIGIN}   (dist/stores)`);
}

function storesIndex(stores) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const items = stores.map((s) => `      <li><a href="./${s.slug}/"><b>${esc(s.name)}</b><span>${esc(s.category)} · ${esc(s.city)}</span></a></li>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Awning sample storefronts</title>
  <link rel="icon" href="favicon.svg" type="image/svg+xml">
  <style>
    body { margin: 0; font: 16px/1.5 ui-sans-serif, system-ui, sans-serif; background: #FBF8F3; color: #101828; }
    main { width: min(720px, 100% - 40px); margin: 64px auto; }
    h1 { font: 600 2rem/1.1 Georgia, serif; margin: 0 0 8px; }
    p { color: #5B6474; }
    ul { list-style: none; padding: 0; display: grid; gap: 10px; }
    a { display: flex; justify-content: space-between; gap: 12px; padding: 16px 18px; border-radius: 14px; background: #fff; border: 1px solid #E7E1D7; color: inherit; text-decoration: none; }
    a:hover { border-color: #0F5C55; }
    span { color: #5B6474; font-size: .875rem; }
  </style>
</head>
<body>
  <main>
    <h1>Sample storefronts</h1>
    <p>These businesses are made up, so every feature can be tried safely. Each one is an open agentic site with its own agent network. Find them all on <a style="display:inline;padding:0;border:0;background:none;color:#0F5C55" href="${AWNING_ORIGIN}/#/main-street">Main Street</a>.</p>
    <ul>
${items}
    </ul>
  </main>
</body>
</html>
`;
}

main();
