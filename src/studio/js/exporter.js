// Builds a storefront .zip in the browser from the kit that ships with the studio.
// The kit is a complete, generic Awning storefront (kit/files.json lists its files);
// the export swaps in the owner's store.json and names the manifest after the business.
import { makeZip } from "./zip.js";

/**
 * The files of an exported storefront.
 *
 * :param kitUrl: The kit folder's address, ending in "/".
 * :param record: The store record for store.json.
 * :param options: {fetch, repoUrl}
 * :return: A promise of [{name, data}], with names inside a folder named after the slug.
 */
export async function storefrontFiles(kitUrl, record, options = {}) {
  const get = options.fetch || globalThis.fetch.bind(globalThis);
  const listing = await get(new URL("files.json", kitUrl));
  if (!listing.ok) {
    throw new Error(`The storefront kit is missing (files.json answered ${listing.status}).`);
  }
  const { files } = await listing.json();
  const folder = record.slug || "my-store";
  const out = [];
  for (const path of files) {
    let data;
    if (path === "store.json") {
      data = JSON.stringify(record, null, 2) + "\n";
    } else {
      const response = await get(new URL(path, kitUrl));
      if (!response.ok) {
        throw new Error(`Could not read ${path} from the kit (${response.status}).`);
      }
      if (path === "agent-manifest.json") {
        data = JSON.stringify(patchManifest(await response.json(), record), null, 2) + "\n";
      } else if (path === "index.html") {
        data = patchPage(await response.text(), record);
      } else if (path === "favicon.svg") {
        data = monogramIcon(record);
      } else {
        data = new Uint8Array(await response.arrayBuffer());
      }
    }
    out.push({ name: `${folder}/${path}`, data });
  }
  out.push({ name: `${folder}/PUBLISH.txt`, data: publishNotes(record, options.repoUrl) });
  return out;
}

export async function storefrontZip(kitUrl, record, options = {}) {
  return makeZip(await storefrontFiles(kitUrl, record, options));
}

export function patchManifest(manifest, record) {
  const next = structuredClone(manifest);
  next.brand = `${record.name} Assistant`;
  if (next.networks && next.networks[0]) {
    next.networks[0].description = `Ask ${record.name} what it sells, what it costs and when it is open, fill your cart and prepare your order.`;
  }
  next.theme = { ...(next.theme || {}), primary: record.theme && record.theme.accent ? record.theme.accent : "#0F5C55" };
  return next;
}

export function patchPage(html, record) {
  const title = escapeHtml(`${record.name}${record.tagline ? " · " + record.tagline : ""}`);
  const description = escapeHtml(record.about ? record.about.slice(0, 160) : `${record.name}: browse, ask the store's assistant and send an order.`);
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${description}">`);
}

export function monogramIcon(record) {
  const words = String(record.name || "A").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const letters = escapeHtml((words.slice(0, 2).map((w) => w[0]).join("") || "A").toUpperCase());
  const accent = record.theme && /^#[0-9a-fA-F]{6}$/.test(record.theme.accent) ? record.theme.accent : "#0F5C55";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${accent}"/><text x="32" y="41" text-anchor="middle" font-family="Georgia, serif" font-size="26" font-weight="700" fill="#fff">${letters}</text></svg>\n`;
}

export function publishNotes(record, repoUrl) {
  return `${record.name}: your open agentic storefront
${"=".repeat(Math.min(72, record.name.length + 33))}

This folder is a complete website. It needs no server, database or monthly fee.
Customers browse it, ask its assistant, and send orders to you on WhatsApp or email.
AI agents on other websites can find it and ask it about your products and hours.

Put it online (about 5 minutes, free)
-------------------------------------
Option A: Netlify Drop (no account needed to try)
  1. Open https://app.netlify.com/drop in your browser.
  2. Drag this whole folder onto the page.
  3. Netlify gives you a web address. Sign up (free) to keep it and rename it.

Option B: Cloudflare Pages
  1. Sign in at https://dash.cloudflare.com and open Workers & Pages.
  2. Create a Pages project, choose "Upload assets" and upload this folder.

Option C: GitHub Pages
  1. Create a public repository and upload these files.
  2. In Settings > Pages, publish from the main branch.

The _headers file tells Netlify and Cloudflare which files other sites' assistants
may read. GitHub Pages already allows it.

Change your store later
-----------------------
Edit store.json (products, prices, hours), or open Awning Studio again, import it,
and download a new copy. Upload the folder again to update the site.

About the assistant
-------------------
Visitors use their own AI key (Otari, OpenRouter or another provider), set in the
assistant's settings. Nothing is sent to you or to Awning. Orders are only prepared:
the customer presses Send in WhatsApp, and you confirm and arrange payment.

Made with Awning${repoUrl ? ` · ${repoUrl}` : ""}
`;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
