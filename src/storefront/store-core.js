// Awning storefront core: the business rules of an Awning storefront, with no DOM.
// The page (app.js), the action bridge (bridge/bridge-actions.js), the Awning Studio
// preview and the Node tests all use this one module, so every path follows the same rules.

export const SCHEMA = "awning.store/v1";

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export const DAY_NAMES = {
  mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday",
  fri: "Friday", sat: "Saturday", sun: "Sunday",
};

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Clean a store record into the shape every other function expects.
 *
 * :param raw: The parsed store.json.
 * :return: A new store object with defaults filled in.
 */
export function normalizeStore(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const contact = s.contact || {};
  const fulfilment = s.fulfilment || {};
  const hours = {};
  for (const day of DAYS) {
    const slot = s.hours && s.hours[day];
    hours[day] = Array.isArray(slot) && slot.length === 2 && TIME.test(slot[0]) && TIME.test(slot[1])
      ? [slot[0], slot[1]]
      : null;
  }
  return {
    schema: SCHEMA,
    slug: str(s.slug, 60) || "my-store",
    name: str(s.name, 80) || "My store",
    tagline: str(s.tagline, 140),
    category: str(s.category, 60),
    city: str(s.city, 60),
    country: str(s.country, 60),
    currency: (str(s.currency, 3) || "USD").toUpperCase(),
    locale: str(s.locale, 20) || "en",
    timezone: str(s.timezone, 60) || "UTC",
    about: str(s.about, 1200),
    demo: Boolean(s.demo),
    contact: {
      whatsapp: digits(contact.whatsapp),
      phone: str(contact.phone, 30),
      email: str(contact.email, 120),
      instagram: str(contact.instagram, 60).replace(/^@/, ""),
      address: str(contact.address, 200),
      mapUrl: safeUrl(contact.mapUrl),
    },
    hours,
    fulfilment: {
      pickup: fulfilment.pickup !== false,
      delivery: Boolean(fulfilment.delivery),
      deliveryArea: str(fulfilment.deliveryArea, 200),
      deliveryFee: money(fulfilment.deliveryFee),
      minimumOrder: money(fulfilment.minimumOrder),
      notes: str(fulfilment.notes, 300),
    },
    payment: str(s.payment, 300),
    policies: str(s.policies, 600),
    theme: { accent: /^#[0-9a-fA-F]{6}$/.test(s.theme && s.theme.accent || "") ? s.theme.accent : "#0F5C55" },
    catalog: uniqueIds((Array.isArray(s.catalog) ? s.catalog : []).slice(0, 200).map(normalizeItem).filter(Boolean)),
  };
}

function uniqueIds(items) {
  const seen = new Set();
  for (const item of items) {
    let id = item.id;
    for (let n = 2; seen.has(id); n++) {
      id = `${item.id}-${n}`;
    }
    item.id = id;
    seen.add(id);
  }
  return items;
}

/**
 * Clean one catalog item.
 *
 * :param raw: The item as stored.
 * :param index: Its place in the catalog, for a fallback id.
 * :return: The item, or null when it has no name.
 */
export function normalizeItem(raw, index = 0) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const name = str(raw.name, 80);
  if (!name) {
    return null;
  }
  return {
    id: slugify(raw.id || name) || `item-${index + 1}`,
    name,
    description: str(raw.description, 400),
    price: money(raw.price),
    priceFrom: Boolean(raw.priceFrom),
    unit: str(raw.unit, 30),
    category: str(raw.category, 40) || "General",
    available: raw.available !== false,
    leadTime: str(raw.leadTime, 60),
    tags: (Array.isArray(raw.tags) ? raw.tags : []).map((t) => str(t, 24)).filter(Boolean).slice(0, 8),
  };
}

/**
 * Turn text into a URL- and id-safe slug.
 *
 * :param text: Any text.
 * :return: Lowercase ASCII words joined by "-", at most 60 characters.
 */
export function slugify(text) {
  return String(text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

/**
 * Format an amount in the store's currency.
 *
 * :param store: The normalized store.
 * :param amount: The amount, in whole currency units.
 * :return: Text such as "₦12,500".
 */
export function formatMoney(store, amount) {
  try {
    return new Intl.NumberFormat(store.locale || "en", {
      style: "currency", currencyDisplay: "narrowSymbol",
      currency: store.currency,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${store.currency} ${Number(amount).toLocaleString("en")}`;
  }
}

/**
 * Work out whether the store is open at a moment, in the store's own time zone.
 *
 * :param store: The normalized store.
 * :param now: The moment to check (Date).
 * :return: {open, day, today: [open, close] | null, label, next}
 */
export function openStatus(store, now = new Date()) {
  const local = zoned(store.timezone, now);
  const day = DAYS[(local.weekday + 6) % 7];
  const today = store.hours[day];
  const minutes = local.hour * 60 + local.minute;
  let open = false;
  if (today) {
    const [o, c] = today.map(toMinutes);
    open = c > o ? minutes >= o && minutes < c : minutes >= o || minutes < c;
  }
  let label;
  if (open) {
    label = `Open now · closes ${today[1]}`;
  } else {
    const next = nextOpening(store, local, day, minutes);
    label = next ? `Closed · opens ${next}` : "Closed";
  }
  return { open, day, dayName: DAY_NAMES[day], today, label, localTime: pad(local.hour) + ":" + pad(local.minute) };
}

function nextOpening(store, local, day, minutes) {
  const start = DAYS.indexOf(day);
  for (let i = 0; i < 8; i++) {
    const d = DAYS[(start + i) % 7];
    const slot = store.hours[d];
    if (!slot) {
      continue;
    }
    if (i === 0 && toMinutes(slot[0]) <= minutes) {
      continue;
    }
    return i === 0 ? `today ${slot[0]}` : i === 1 ? `tomorrow ${slot[0]}` : `${DAY_NAMES[d]} ${slot[0]}`;
  }
  return null;
}

/**
 * Search the catalog.
 *
 * :param store: The normalized store.
 * :param options: {query, category, maxPrice, includeUnavailable, limit}
 * :return: {count, items, categories}
 */
export function searchCatalog(store, options = {}) {
  const words = String(options.query || "").toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const category = String(options.category || "").toLowerCase();
  const maxPrice = typeof options.maxPrice === "number" ? options.maxPrice : null;
  const limit = Math.min(Math.max(options.limit || 50, 1), 100);
  const scored = [];
  for (const item of store.catalog) {
    if (!options.includeUnavailable && !item.available) {
      continue;
    }
    if (category && item.category.toLowerCase() !== category) {
      continue;
    }
    if (maxPrice !== null && item.price > maxPrice) {
      continue;
    }
    const hay = `${item.name} ${item.description} ${item.category} ${item.tags.join(" ")}`.toLowerCase();
    let score = 0;
    for (const w of words) {
      const stem = w.length > 4 ? w.replace(/(es|s)$/, "") : w;
      if (hay.includes(stem)) {
        score += item.name.toLowerCase().includes(stem) ? 3 : 1;
      }
    }
    if (words.length && score === 0) {
      continue;
    }
    scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const items = scored.slice(0, limit).map(({ item }) => publicItem(store, item));
  return { count: items.length, items, categories: categories(store) };
}

/**
 * List the catalog categories, in catalog order.
 *
 * :param store: The normalized store.
 * :return: Category names.
 */
export function categories(store) {
  return [...new Set(store.catalog.map((i) => i.category))];
}

/**
 * Describe an item for a visitor or an agent.
 *
 * :param store: The normalized store.
 * :param item: A catalog item.
 * :return: The item with a formatted price.
 */
export function publicItem(store, item) {
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    category: item.category,
    price: item.price,
    priceText: item.price === 0 && !item.priceFrom
      ? "Free"
      : (item.priceFrom ? "from " : "") + formatMoney(store, item.price) + (item.unit ? ` / ${item.unit}` : ""),
    priceFrom: item.priceFrom,
    unit: item.unit,
    available: item.available,
    leadTime: item.leadTime,
    tags: item.tags,
  };
}

/**
 * The public facts about a business: what its page shows, for visitors and other sites.
 *
 * :param store: The normalized store.
 * :param pageUrl: The storefront's page address.
 * :param now: The moment for the open-now status.
 * :return: Plain data.
 */
export function businessProfile(store, pageUrl, now = new Date()) {
  const status = openStatus(store, now);
  const hours = DAYS.map((d) => ({ day: DAY_NAMES[d], hours: store.hours[d] ? `${store.hours[d][0]}–${store.hours[d][1]}` : "Closed" }));
  return {
    name: store.name,
    tagline: store.tagline,
    category: store.category,
    location: [store.city, store.country].filter(Boolean).join(", "),
    about: store.about,
    sampleStore: store.demo,
    currency: store.currency,
    openNow: status.open,
    openStatus: status.label,
    localTime: status.localTime,
    timezone: store.timezone,
    hours,
    ordering: {
      pickup: store.fulfilment.pickup,
      delivery: store.fulfilment.delivery,
      deliveryArea: store.fulfilment.deliveryArea,
      deliveryFee: store.fulfilment.delivery ? formatMoney(store, store.fulfilment.deliveryFee) : null,
      minimumOrder: store.fulfilment.minimumOrder ? formatMoney(store, store.fulfilment.minimumOrder) : null,
      notes: store.fulfilment.notes,
      howOrdersWork: store.contact.whatsapp
        ? "Orders are sent to the business on WhatsApp, which confirms them and arranges payment."
        : store.contact.email
          ? "Orders are sent to the business by email, which confirms them and arranges payment."
          : "This business takes orders by phone or in person.",
    },
    payment: store.payment,
    policies: store.policies,
    contact: {
      whatsapp: store.contact.whatsapp ? `+${store.contact.whatsapp}` : "",
      phone: store.contact.phone,
      email: store.contact.email,
      instagram: store.contact.instagram ? `https://instagram.com/${store.contact.instagram}` : "",
      address: store.contact.address,
      map: store.contact.mapUrl,
    },
    page: pageUrl || "",
    categories: categories(store),
    itemCount: store.catalog.filter((i) => i.available).length,
  };
}

/**
 * A shopping cart with a version number that changes with every change.
 */
export class Cart {
  constructor(store) {
    this.store = store;
    this.lines = new Map();
    this.version = 0;
  }

  /**
   * Add a quantity of an item.
   *
   * :param id: Catalog item id.
   * :param quantity: Whole number from 1 to 99.
   * :return: {ok: true} or {ok: false, reason}
   */
  add(id, quantity) {
    const item = this.store.catalog.find((i) => i.id === id);
    if (!item) {
      return { ok: false, reason: `There is no item "${id}" in this catalog.` };
    }
    if (!item.available) {
      return { ok: false, reason: `${item.name} is not available right now.` };
    }
    const q = Math.trunc(Number(quantity));
    if (!(q >= 1 && q <= 99)) {
      return { ok: false, reason: "Quantity must be a whole number from 1 to 99." };
    }
    const next = Math.min((this.lines.get(id) || 0) + q, 99);
    this.lines.set(id, next);
    this.version += 1;
    return { ok: true };
  }

  /**
   * Set an item's quantity. 0 removes it.
   *
   * :param id: Catalog item id.
   * :param quantity: Whole number from 0 to 99.
   * :return: {ok: true} or {ok: false, reason}
   */
  set(id, quantity) {
    const item = this.store.catalog.find((i) => i.id === id);
    if (!item) {
      return { ok: false, reason: `There is no item "${id}" in this catalog.` };
    }
    const q = Math.trunc(Number(quantity));
    if (!(q >= 0 && q <= 99)) {
      return { ok: false, reason: "Quantity must be a whole number from 0 to 99." };
    }
    if (q > 0 && !item.available) {
      return { ok: false, reason: `${item.name} is not available right now.` };
    }
    if (q === 0) {
      this.lines.delete(id);
    } else {
      this.lines.set(id, q);
    }
    this.version += 1;
    return { ok: true };
  }

  clear() {
    this.lines.clear();
    this.version += 1;
  }

  /**
   * The cart as plain data.
   *
   * :return: {version, lines, itemCount, subtotal, subtotalText}
   */
  summary() {
    const lines = [];
    let subtotal = 0;
    let count = 0;
    for (const [id, quantity] of this.lines) {
      const item = this.store.catalog.find((i) => i.id === id);
      if (!item) {
        continue;
      }
      const total = item.price * quantity;
      subtotal += total;
      count += quantity;
      lines.push({
        id, name: item.name, quantity, unitPrice: item.price, priceFrom: item.priceFrom,
        lineTotal: total, lineTotalText: (item.priceFrom ? "from " : "") + formatMoney(this.store, total),
      });
    }
    const estimate = lines.some((l) => l.priceFrom);
    return {
      version: this.version,
      lines,
      itemCount: count,
      subtotal,
      subtotalText: (estimate ? "from " : "") + formatMoney(this.store, subtotal),
      isEstimate: estimate,
    };
  }
}

/**
 * Check an order before it is sent. Changes nothing.
 *
 * :param store: The normalized store.
 * :param cart: The Cart.
 * :param details: {customerName, fulfilment, address, note, expectedVersion}
 * :return: {ok: false, reason, field} or {ok: true, ...the order summary}
 */
export function checkOrder(store, cart, details = {}) {
  const summary = cart.summary();
  if (!summary.lines.length) {
    return { ok: false, reason: "The cart is empty. Add items first.", field: "cart" };
  }
  if (typeof details.expectedVersion === "number" && details.expectedVersion !== summary.version) {
    return { ok: false, reason: `The cart changed (now version ${summary.version}). Read the cart again and check it with the visitor.`, field: "expectedVersion" };
  }
  const name = str(details.customerName, 80);
  if (!name) {
    return { ok: false, reason: "Please give the name to put on the order.", field: "customerName" };
  }
  const fulfilment = details.fulfilment === "delivery" ? "delivery" : details.fulfilment === "pickup" ? "pickup" : "";
  if (!fulfilment) {
    return { ok: false, reason: "Choose pickup or delivery.", field: "fulfilment" };
  }
  if (fulfilment === "delivery" && !store.fulfilment.delivery) {
    return { ok: false, reason: `${store.name} does not deliver. Pickup is available.`, field: "fulfilment" };
  }
  if (fulfilment === "pickup" && !store.fulfilment.pickup) {
    return { ok: false, reason: `${store.name} does not offer pickup. Delivery is available.`, field: "fulfilment" };
  }
  const address = str(details.address, 200);
  if (fulfilment === "delivery" && address.length < 6) {
    return { ok: false, reason: "Please give the delivery address.", field: "address" };
  }
  if (store.fulfilment.minimumOrder && summary.subtotal < store.fulfilment.minimumOrder) {
    return { ok: false, reason: `The minimum order is ${formatMoney(store, store.fulfilment.minimumOrder)}. The cart is ${summary.subtotalText}.`, field: "cart" };
  }
  const channel = store.contact.whatsapp ? "whatsapp" : store.contact.email ? "email" : "";
  if (!channel) {
    return { ok: false, reason: `${store.name} has not set up WhatsApp or email ordering. Call ${store.contact.phone || "the business"} instead.`, field: "channel" };
  }
  const fee = fulfilment === "delivery" ? store.fulfilment.deliveryFee : 0;
  const total = summary.subtotal + fee;
  return {
    ok: true,
    channel,
    channelLabel: channel === "whatsapp" ? "WhatsApp" : "email",
    customerName: name,
    fulfilment,
    address: fulfilment === "delivery" ? address : "",
    note: str(details.note, 300),
    lines: summary.lines,
    subtotalText: summary.subtotalText,
    deliveryFeeText: fee ? formatMoney(store, fee) : "",
    total,
    totalText: (summary.isEstimate ? "from " : "") + formatMoney(store, total),
    isEstimate: summary.isEstimate,
    version: summary.version,
  };
}

/**
 * Write the order message the business receives.
 *
 * :param store: The normalized store.
 * :param order: A successful checkOrder() result.
 * :param reference: The order reference.
 * :return: Plain text.
 */
export function orderMessage(store, order, reference) {
  const rows = order.lines.map((l) => `• ${l.quantity} × ${l.name} — ${l.lineTotalText}`);
  return [
    `Hello ${store.name}, I'd like to order (ref ${reference}):`,
    ...rows,
    order.deliveryFeeText ? `Delivery fee: ${order.deliveryFeeText}` : "",
    `Total: ${order.totalText}${order.isEstimate ? " (estimate, please confirm)" : ""}`,
    `Name: ${order.customerName}`,
    order.fulfilment === "delivery" ? `Delivery to: ${order.address}` : "Pickup",
    order.note ? `Note: ${order.note}` : "",
    "Sent from my Awning storefront order.",
  ].filter(Boolean).join("\n");
}

/**
 * The link that opens the order in the business's channel.
 *
 * :param store: The normalized store.
 * :param order: A successful checkOrder() result.
 * :param message: The order message.
 * :return: A wa.me or mailto: URL.
 */
export function orderLink(store, order, message) {
  if (order.channel === "whatsapp") {
    return `https://wa.me/${store.contact.whatsapp}?text=${encodeURIComponent(message)}`;
  }
  return `mailto:${encodeURIComponent(store.contact.email)}?subject=${encodeURIComponent(`Order for ${store.name}`)}&body=${encodeURIComponent(message)}`;
}

/**
 * Make a short, readable order reference.
 *
 * :param random: A function returning numbers in [0, 1), for tests.
 * :return: Text such as "AWN-7K3Q9".
 */
export function orderReference(random = Math.random) {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 5; i++) {
    code += alphabet[Math.floor(random() * alphabet.length)];
  }
  return `AWN-${code}`;
}

/**
 * List what a store still needs before it is ready to publish.
 *
 * :param store: The normalized store.
 * :return: {ready, missing: [text], tips: [text]}
 */
export function readiness(store) {
  const missing = [];
  const tips = [];
  if (!store.name || store.name === "My store") missing.push("Business name");
  if (!store.category) missing.push("Category");
  if (!store.city) missing.push("City");
  if (!store.contact.whatsapp && !store.contact.email) missing.push("A WhatsApp number or email for orders");
  if (!store.catalog.length) missing.push("At least one product or service");
  if (!DAYS.some((d) => store.hours[d])) missing.push("Opening hours");
  if (!store.fulfilment.pickup && !store.fulfilment.delivery) missing.push("Pickup or delivery");
  if (!store.about) tips.push("Add a short description so agents can explain what you do.");
  if (store.catalog.length && store.catalog.every((i) => !i.description)) tips.push("Describe your items: agents answer better with details such as size, ingredients or lead time.");
  if (store.fulfilment.delivery && !store.fulfilment.deliveryArea) tips.push("Say where you deliver.");
  if (!store.payment) tips.push("Say how customers pay, such as bank transfer or cash on delivery.");
  return { ready: missing.length === 0, missing, tips };
}

// Helpers.

function str(value, max) {
  return typeof value === "string" || typeof value === "number"
    ? String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max)
    : "";
}

function digits(value) {
  return String(value || "").replace(/\D/g, "").replace(/^00/, "").slice(0, 15);
}

function money(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

function safeUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function zoned(timeZone, date) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date);
  }
  const get = (type) => parts.find((p) => p.type === type)?.value;
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { weekday, hour: Number(get("hour")) % 24, minute: Number(get("minute")) };
}
