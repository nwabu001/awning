#!/usr/bin/env node
// Serves a built site the way Netlify or Cloudflare Pages would, including the rules in
// its _headers file, so the CORS headers on each storefront's public files can be tested
// on this machine.
//
// Usage: node tools/serve.mjs <dir> [--port 8080] [--host 127.0.0.1]
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const ROOT = resolve(args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--"))) || ".");
const PORT = Number(option("--port", 8080));
const HOST = option("--host", "127.0.0.1");

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".ico": "image/x-icon",
};

/** Parse a Netlify-style _headers file into [{pattern, headers}]. */
function readRules() {
  const file = join(ROOT, "_headers");
  if (!existsSync(file)) return [];
  const rules = [];
  let current = null;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (/^\s/.test(line)) {
      const at = line.indexOf(":");
      if (current && at > 0) current.headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    } else {
      const pattern = line.trim();
      const regex = new RegExp("^" + pattern.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$");
      current = { regex, headers: [] };
      rules.push(current);
    }
  }
  return rules;
}

const RULES = readRules();

createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT)) {
    res.writeHead(403).end();
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!path.endsWith("/")) {
      res.writeHead(301, { Location: path + "/" }).end();
      return;
    }
    file = join(file, "index.html");
    path += "index.html";
  }
  if (!existsSync(file)) {
    res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
    return;
  }
  const headers = { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" };
  for (const rule of RULES) {
    if (rule.regex.test(path)) for (const [k, v] of rule.headers) headers[k] = v;
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204, headers).end();
    return;
  }
  res.writeHead(200, headers);
  res.end(req.method === "HEAD" ? undefined : readFileSync(file));
}).listen(PORT, HOST, () => console.log(`Serving ${ROOT} at http://${HOST === "::1" ? "[::1]" : HOST}:${PORT}/`));
