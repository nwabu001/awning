// Awning Studio's draft: the storefront a business owner is building. Pure logic, no DOM.
// The studio page, its site actions (what the assistant can change) and the tests all use
// this one class, so the page and the assistant follow the same rules.
import * as core from "./store-core.js";

export const DRAFT_KEY = "awning.draft.v1";

export const CURRENCIES = ["NGN", "GHS", "KES", "ZAR", "EGP", "MAD", "XOF", "XAF", "UGX", "TZS", "RWF", "ETB", "USD", "EUR", "GBP", "CAD", "INR", "PKR", "BDT", "PHP", "IDR", "BRL", "MXN"];

export const ACCENTS = ["#0F5C55", "#B4491A", "#6D28D9", "#0E7490", "#BE185D", "#3F6212", "#9D174D", "#1D4ED8", "#101828"];

/**
 * Starting points, so an owner never faces an empty form.
 */
export const STARTERS = {
  blank: {
    name: "", tagline: "", category: "", city: "", country: "", currency: "NGN", locale: "en", timezone: "Africa/Lagos",
    about: "", contact: {}, hours: {}, fulfilment: { pickup: true, delivery: false }, payment: "", catalog: [],
  },
  food: {
    name: "", tagline: "Fresh home-style meals, cooked to order", category: "Restaurant & catering", currency: "NGN", timezone: "Africa/Lagos",
    hours: { mon: ["09:00", "20:00"], tue: ["09:00", "20:00"], wed: ["09:00", "20:00"], thu: ["09:00", "20:00"], fri: ["09:00", "21:00"], sat: ["10:00", "21:00"], sun: null },
    fulfilment: { pickup: true, delivery: true, deliveryFee: 1500 }, payment: "Bank transfer or cash on pickup",
    catalog: [
      { name: "Jollof rice with chicken", price: 4500, unit: "plate", category: "Meals", description: "Smoky jollof with a chicken quarter and plantain." },
      { name: "Small chops box", price: 6000, unit: "box", category: "Small chops", description: "Puff-puff, spring rolls, samosas and gizzard for two." },
    ],
  },
  fashion: {
    name: "", tagline: "Made-to-measure clothing", category: "Tailoring & fashion", currency: "NGN", timezone: "Africa/Lagos",
    hours: { mon: ["10:00", "19:00"], tue: ["10:00", "19:00"], wed: ["10:00", "19:00"], thu: ["10:00", "19:00"], fri: ["10:00", "19:00"], sat: ["10:00", "17:00"], sun: null },
    fulfilment: { pickup: true, delivery: true, deliveryFee: 3000 }, payment: "Deposit to start, balance at pickup",
    catalog: [
      { name: "Kaftan (sewing only)", price: 35000, priceFrom: true, category: "Men", leadTime: "10 days", description: "Cut to your measurements, using your fabric." },
      { name: "Alterations", price: 5000, priceFrom: true, unit: "piece", category: "Services", leadTime: "3 days" },
    ],
  },
  services: {
    name: "", tagline: "Quick, honest repairs", category: "Repairs & services", currency: "NGN", timezone: "Africa/Lagos",
    hours: { mon: ["08:00", "18:00"], tue: ["08:00", "18:00"], wed: ["08:00", "18:00"], thu: ["08:00", "18:00"], fri: ["08:00", "18:00"], sat: ["09:00", "15:00"], sun: null },
    fulfilment: { pickup: true, delivery: false }, payment: "Cash or transfer when the job is done",
    catalog: [
      { name: "Diagnosis", price: 3000, category: "Repairs", leadTime: "Same day" },
      { name: "Screen replacement", price: 25000, priceFrom: true, category: "Repairs", leadTime: "1 day" },
    ],
  },
};

const TEXT_FIELDS = { name: 80, tagline: 140, category: 60, city: 60, country: 60, about: 1200, payment: 300, policies: 600 };

/**
 * The draft storefront and the operations that change it.
 */
export class Draft {
  /**
   * :param raw: A saved draft, or nothing for the food starter.
   */
  constructor(raw) {
    this.version = 0;
    this.replace(raw || STARTERS.food);
    this.untouched = !raw;
  }

  /**
   * The draft the assistant works on. The sample a first visit shows is only an example, so
   * the assistant starts from a blank draft instead of mixing sample items into a real store.
   */
  get ownerDraft() {
    if (!this.untouched) {
      return this;
    }
    const blank = new Draft(STARTERS.blank);
    blank.version = this.version;
    return blank;
  }

  /**
   * Replace the whole draft, keeping its version count going.
   */
  replace(raw) {
    this.raw = core.normalizeStore({ ...structuredClone(raw), demo: false });
    this.raw.slug = core.slugify(this.raw.name) || "my-store";
    if (!raw || !raw.name) {
      this.raw.name = "";
    }
    this.untouched = false;
    this.version += 1;
    return this;
  }

  /** The normalized store, as the storefront will show it. */
  get store() {
    const store = core.normalizeStore({ ...this.raw, name: this.raw.name || "Your business" });
    store.slug = core.slugify(this.raw.name) || "my-store";
    return store;
  }

  /** Plain data for saving. */
  toJSON() {
    return structuredClone(this.raw);
  }

  /** The draft as the assistant and the page read it. */
  summary() {
    const store = this.store;
    const check = core.readiness({ ...store, name: this.raw.name || "My store" });
    return {
      version: this.version,
      slug: store.slug,
      business: {
        name: this.raw.name,
        tagline: store.tagline,
        category: store.category,
        city: store.city,
        country: store.country,
        currency: store.currency,
        timezone: store.timezone,
        about: store.about,
        payment: store.payment,
        policies: store.policies,
        accent: store.theme.accent,
      },
      contact: store.contact,
      hours: core.DAYS.map((d) => ({ day: d, open: store.hours[d] ? store.hours[d][0] : null, close: store.hours[d] ? store.hours[d][1] : null })),
      fulfilment: store.fulfilment,
      catalog: store.catalog.map((item) => core.publicItem(store, item)),
      readiness: check,
    };
  }

  /**
   * Change the business's own facts. Only the fields given change.
   */
  updateBusiness(fields = {}) {
    const next = structuredClone(this.raw);
    for (const [key, max] of Object.entries(TEXT_FIELDS)) {
      if (typeof fields[key] === "string") {
        next[key] = fields[key].trim().slice(0, max);
      }
    }
    if (typeof fields.currency === "string") {
      const code = fields.currency.trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(code)) {
        return { ok: false, reason: "Currency must be a three-letter code such as NGN, GHS or KES." };
      }
      next.currency = code;
    }
    if (typeof fields.timezone === "string") {
      if (!validTimeZone(fields.timezone)) {
        return { ok: false, reason: `"${fields.timezone}" is not a time zone. Use a name such as Africa/Lagos.` };
      }
      next.timezone = fields.timezone;
    }
    if (typeof fields.accent === "string") {
      if (!/^#[0-9a-fA-F]{6}$/.test(fields.accent)) {
        return { ok: false, reason: "The colour must be a hex code such as #0F5C55." };
      }
      next.theme = { accent: fields.accent };
    }
    return this.commit(next);
  }

  /**
   * Change how customers reach the business.
   */
  setContact(fields = {}) {
    const next = structuredClone(this.raw);
    next.contact = { ...next.contact };
    if (typeof fields.whatsapp === "string") {
      const digits = fields.whatsapp.replace(/\D/g, "").replace(/^00/, "");
      if (digits && (digits.length < 8 || digits.length > 15)) {
        return { ok: false, reason: "The WhatsApp number needs the country code, such as +234 803 123 4567." };
      }
      if (digits.startsWith("0")) {
        return { ok: false, reason: "Write the WhatsApp number with the country code instead of the leading 0, such as +234 803 123 4567." };
      }
      next.contact.whatsapp = digits;
    }
    if (typeof fields.email === "string") {
      const email = fields.email.trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, reason: "That email address does not look complete." };
      }
      next.contact.email = email;
    }
    for (const key of ["phone", "instagram", "address", "mapUrl"]) {
      if (typeof fields[key] === "string") {
        next.contact[key] = fields[key].trim();
      }
    }
    return this.commit(next);
  }

  /**
   * Set opening hours for some days. open and close are "HH:MM"; closed true closes them.
   */
  setHours({ days = [], open = "", close = "", closed = false } = {}) {
    const chosen = expandDays(days);
    if (!chosen.length) {
      return { ok: false, reason: "Name the days, such as mon, tue or weekdays." };
    }
    if (!closed) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(open) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(close)) {
        return { ok: false, reason: "Opening and closing times are 24-hour times such as 08:00 and 20:00." };
      }
      if (close <= open) {
        return { ok: false, reason: "The closing time must be after the opening time on the same day." };
      }
    }
    const next = structuredClone(this.raw);
    next.hours = { ...next.hours };
    for (const day of chosen) {
      next.hours[day] = closed ? null : [open, close];
    }
    return this.commit(next);
  }

  /**
   * Set pickup, delivery and their terms.
   */
  setFulfilment(fields = {}) {
    const next = structuredClone(this.raw);
    next.fulfilment = { ...next.fulfilment };
    for (const key of ["pickup", "delivery"]) {
      if (typeof fields[key] === "boolean") next.fulfilment[key] = fields[key];
    }
    for (const key of ["deliveryFee", "minimumOrder"]) {
      if (fields[key] !== undefined) {
        const n = Number(fields[key]);
        if (!Number.isFinite(n) || n < 0) {
          return { ok: false, reason: `${key === "deliveryFee" ? "The delivery fee" : "The minimum order"} must be 0 or more.` };
        }
        next.fulfilment[key] = n;
      }
    }
    for (const key of ["deliveryArea", "notes"]) {
      if (typeof fields[key] === "string") next.fulfilment[key] = fields[key].trim();
    }
    if (!next.fulfilment.pickup && !next.fulfilment.delivery) {
      return { ok: false, reason: "Offer pickup, delivery or both." };
    }
    return this.commit(next);
  }

  /**
   * Add products or services. Each needs a name and a price.
   */
  addItems(items = []) {
    if (!Array.isArray(items) || !items.length) {
      return { ok: false, reason: "Give at least one item with a name and a price." };
    }
    const next = structuredClone(this.raw);
    next.catalog = [...next.catalog];
    if (next.catalog.length + items.length > 200) {
      return { ok: false, reason: "A storefront holds up to 200 items." };
    }
    const added = [];
    for (const raw of items) {
      const item = core.normalizeItem(raw, next.catalog.length);
      if (!item) {
        return { ok: false, reason: "Every item needs a name." };
      }
      if (!(Number(raw.price) >= 0)) {
        return { ok: false, reason: `Give a price for ${item.name} (0 for free).` };
      }
      next.catalog.push(item);
      added.push(item.name);
    }
    const result = this.commit(next);
    return result.ok ? { ...result, added } : result;
  }

  /**
   * Change one item, by id. Only the fields given change.
   */
  updateItem(id, changes = {}) {
    const next = structuredClone(this.raw);
    const index = next.catalog.findIndex((i) => i.id === id);
    if (index < 0) {
      return { ok: false, reason: `There is no item "${id}" in the catalog.` };
    }
    const merged = { ...next.catalog[index] };
    for (const key of ["name", "description", "unit", "category", "leadTime"]) {
      if (typeof changes[key] === "string") merged[key] = changes[key];
    }
    for (const key of ["available", "priceFrom"]) {
      if (typeof changes[key] === "boolean") merged[key] = changes[key];
    }
    if (changes.price !== undefined) {
      const n = Number(changes.price);
      if (!Number.isFinite(n) || n < 0) {
        return { ok: false, reason: "The price must be 0 or more." };
      }
      merged.price = n;
    }
    const item = core.normalizeItem({ ...merged, id }, index);
    if (!item) {
      return { ok: false, reason: "An item needs a name." };
    }
    next.catalog[index] = { ...item, id };
    return this.commit(next);
  }

  /** Take an item out of the catalog. */
  removeItem(id) {
    const next = structuredClone(this.raw);
    const before = next.catalog.length;
    next.catalog = next.catalog.filter((i) => i.id !== id);
    if (next.catalog.length === before) {
      return { ok: false, reason: `There is no item "${id}" in the catalog.` };
    }
    return this.commit(next);
  }

  /** The record a storefront's store.json holds. */
  storeRecord() {
    const store = this.store;
    return { ...store, schema: core.SCHEMA, demo: false, name: this.raw.name || "My store" };
  }

  commit(next) {
    const name = next.name;
    this.raw = core.normalizeStore(next);
    this.raw.name = name ? this.raw.name : "";
    this.untouched = false;
    this.version += 1;
    return { ok: true, version: this.version, readiness: this.summary().readiness };
  }
}

/**
 * Turn day names and groups ("weekdays", "weekend", "every day") into day keys.
 */
export function expandDays(days) {
  const out = new Set();
  for (const raw of Array.isArray(days) ? days : [days]) {
    const d = String(raw || "").trim().toLowerCase();
    if (["weekdays", "mon-fri"].includes(d)) ["mon", "tue", "wed", "thu", "fri"].forEach((x) => out.add(x));
    else if (["weekend", "weekends"].includes(d)) ["sat", "sun"].forEach((x) => out.add(x));
    else if (["every day", "everyday", "daily", "all"].includes(d)) core.DAYS.forEach((x) => out.add(x));
    else if (core.DAYS.includes(d.slice(0, 3))) out.add(d.slice(0, 3));
  }
  return core.DAYS.filter((d) => out.has(d));
}

export function validTimeZone(zone) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return /\//.test(zone) || zone === "UTC";
  } catch {
    return false;
  }
}

/**
 * Load the draft saved in this browser, if any.
 */
export function loadDraft(storage) {
  try {
    const saved = storage && storage.getItem(DRAFT_KEY);
    return saved ? new Draft(JSON.parse(saved)) : new Draft();
  } catch {
    return new Draft();
  }
}

export function saveDraft(storage, draft) {
  try {
    storage && storage.setItem(DRAFT_KEY, JSON.stringify(draft.toJSON()));
  } catch {
    // Private mode or a full disk: the draft still lives in this tab.
  }
}
