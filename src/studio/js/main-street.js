// Main Street: the directory of open agentic storefronts. Pure logic, no DOM.
import * as core from "./store-core.js";

/**
 * Search the directory.
 *
 * :param entries: directory.json "stores".
 * :param options: {query, category, country, openNow, now}
 * :return: {count, stores}
 */
export function searchDirectory(entries, options = {}) {
  const words = String(options.query || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
  const category = String(options.category || "").toLowerCase();
  const country = String(options.country || "").toLowerCase();
  const now = options.now || new Date();
  const scored = [];
  for (const entry of entries) {
    if (category && String(entry.category).toLowerCase() !== category) continue;
    if (country && String(entry.country).toLowerCase() !== country) continue;
    const status = core.openStatus(core.normalizeStore({ hours: entry.hours, timezone: entry.timezone }), now);
    if (options.openNow && !status.open) continue;
    const hay = [entry.name, entry.tagline, entry.category, entry.city, entry.country, entry.summary, ...(entry.keywords || [])].join(" ").toLowerCase();
    let score = 0;
    for (const w of words) {
      const stem = w.length > 4 ? w.replace(/(es|s)$/, "") : w;
      if (hay.includes(stem)) score += String(entry.name).toLowerCase().includes(stem) ? 3 : 1;
    }
    if (words.length && score === 0) continue;
    scored.push({ entry, score, status });
  }
  scored.sort((a, b) => b.score - a.score);
  return {
    count: scored.length,
    stores: scored.map(({ entry, status }) => ({
      slug: entry.slug,
      name: entry.name,
      tagline: entry.tagline,
      category: entry.category,
      location: [entry.city, entry.country].filter(Boolean).join(", "),
      openNow: status.open,
      openStatus: status.label,
      delivery: entry.delivery,
      deliveryArea: entry.deliveryArea,
      currency: entry.currency,
      highlights: entry.highlights,
      page: entry.page,
      network: entry.network,
      assistantTool: entry.tool,
      sampleStore: entry.sample,
    })),
  };
}

export function directoryFacets(entries) {
  const uniq = (values) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return { categories: uniq(entries.map((e) => e.category)), countries: uniq(entries.map((e) => e.country)) };
}

/**
 * The directory entry for one store record, as the build and the studio write it.
 *
 * :param store: A store record.
 * :param pageUrl: The storefront's address, ending in "/".
 */
export function directoryEntry(store, pageUrl) {
  const s = core.normalizeStore(store);
  const network = new URL("storefront", pageUrl).href;
  return {
    slug: s.slug,
    name: s.name,
    tagline: s.tagline,
    category: s.category,
    city: s.city,
    country: s.country,
    currency: s.currency,
    timezone: s.timezone,
    hours: s.hours,
    summary: s.about.slice(0, 280),
    keywords: [...new Set(s.catalog.flatMap((i) => [i.name, i.category, ...i.tags]))].slice(0, 40),
    highlights: s.catalog.filter((i) => i.available).slice(0, 3).map((i) => core.publicItem(s, i).name + " · " + core.publicItem(s, i).priceText),
    delivery: s.fulfilment.delivery,
    deliveryArea: s.fulfilment.deliveryArea,
    accent: s.theme.accent,
    page: pageUrl,
    network,
    tool: new URL(network).pathname.replace(/^\/+/, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, ""),
    sample: s.demo,
  };
}
