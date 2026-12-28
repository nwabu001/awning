// Awning's page: the overview, the Studio, Main Street and the guide.
// App.page is the one object the page's own controls, the assistant's site actions
// (site-actions.js) and the confirmation dialog (site.js) all use.
import * as core from "./store-core.js";
import { Draft, STARTERS, ACCENTS, CURRENCIES, loadDraft, saveDraft } from "./studio-core.js";
import { searchDirectory, directoryFacets } from "./main-street.js";
import { storefrontZip } from "./exporter.js";

// Tests set globalThis.AWNING_TEST_DIRECTORY before importing: the page then runs
// headless, with the same operations and no DOM.
const HEADLESS = Boolean(globalThis.AWNING_TEST_DIRECTORY);
const HERE = () => (globalThis.location ? location.href : "http://localhost:8080/");
const ROUTES = ["home", "studio", "main-street", "how"];
const TITLES = {
  "home": "Awning · Every small business, open to agents",
  "studio": "Studio · Awning",
  "main-street": "Main Street · Awning",
  "how": "How it works · Awning",
};

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false) {
      el.append(typeof child === "object" ? child : String(child));
    }
  }
  return el;
}

const $ = (id) => document.getElementById(id);

/**
 * Awning's facts, for the assistant. Kept next to the page so they say the same.
 */
const GUIDE = {
  what: "Awning is a free, open-source studio that turns a small business (a kitchen, tailor, farm, salon, florist or repair shop) into an open agentic storefront: a website with a product catalog, a cart, an AI assistant that prepares WhatsApp or email orders, and a public agent network that other sites' agents can ask.",
  steps: [
    "Describe the business in the Studio, by hand or by asking this assistant.",
    "Download the storefront as a .zip: a complete static website.",
    "Publish it for free, for example by dragging the folder onto Netlify Drop (https://app.netlify.com/drop), or with Cloudflare Pages or GitHub Pages. PUBLISH.txt inside the folder explains each.",
    "List it on Main Street through the listing form on the How it works page.",
  ],
  cost: "Awning and its storefronts are free. Static hosts serve them free. Visitors who chat with a store's assistant use their own AI key; the business pays nothing for AI.",
  orders: "A storefront prepares orders only. The customer confirms on screen, then presses Send in WhatsApp (or email). The business confirms and arranges payment. Storefronts take no payments.",
  privacy: "Other sites' agents can read a store's public details, products, prices and hours. They never see a customer's cart, name or address.",
  spec: "Every Awning site follows the Worldwide Agentic Web MVP spec: a public agent-manifest.json, an agent network in the Neuro SAN data model, a browser runtime and a chat interface.",
  cannot: "Awning cannot publish a site for the owner, register a domain, take payments, or list a store on Main Street by itself: the owner does those steps.",
};

/**
 * The page object.
 */
class AwningPage {
  constructor(directory) {
    this.directory = directory;
    this.draft = HEADLESS ? new Draft() : loadDraft(globalThis.localStorage);
    this.filters = { query: "", category: "", country: "", openNow: false };
    this.route = "home";
    this.tab = "business";
    this.lastDownload = null;
    this.bind();
    this.renderAll();
  }

  // ----- Operations: the page, the assistant and the tests call these. -----

  getDraft() {
    return { ...this.draft.ownerDraft.summary(), lastDownload: this.lastDownload };
  }

  /** Run the assistant's draft change, then save it and show it in the Studio. */
  change(operation, tab) {
    const draft = this.draft.ownerDraft;
    const result = operation(draft);
    if (!result.ok) {
      return result;
    }
    this.draft = draft;
    if (!HEADLESS) {
      saveDraft(globalThis.localStorage, this.draft);
      if (this.route !== "studio") this.go("studio");
      if (tab) this.selectTab(tab);
      this.renderStudio();
    }
    return { ok: true, draft: this.draft.summary() };
  }

  updateBusiness(fields) { return this.change((d) => d.updateBusiness(fields), "business"); }
  setContact(fields) { return this.change((d) => d.setContact(fields), "ordering"); }
  setHours(fields) { return this.change((d) => d.setHours(fields), "hours"); }
  setFulfilment(fields) { return this.change((d) => d.setFulfilment(fields), "ordering"); }
  addItems(items) { return this.change((d) => d.addItems(items), "catalog"); }
  updateItem(id, changes) { return this.change((d) => d.updateItem(id, changes), "catalog"); }
  removeItem(id) { return this.change((d) => d.removeItem(id), "catalog"); }

  startFrom(kind) {
    return this.change((d) => {
      d.replace(STARTERS[kind] || STARTERS.blank);
      return { ok: true };
    }, "business");
  }

  searchStorefronts(options = {}) {
    return searchDirectory(this.directory.stores, options);
  }

  showStorefronts(options = {}) {
    this.filters = {
      query: String(options.query || ""),
      category: String(options.category || ""),
      country: String(options.country || ""),
      openNow: Boolean(options.openNow),
    };
    const found = this.searchStorefronts(this.filters);
    if (!HEADLESS) {
      this.go("main-street");
      this.renderMainStreet();
    }
    return { ok: true, shown: found.count, names: found.stores.map((s) => s.name) };
  }

  getGuide() {
    return GUIDE;
  }

  /**
   * Check that the storefront can be downloaded now.
   */
  checkDownload(details = {}) {
    if (details.expectedVersion !== undefined && details.expectedVersion !== this.draft.version) {
      return { ok: false, reason: `The draft changed (now version ${this.draft.version}). Read it again and check it with the owner.` };
    }
    const summary = this.draft.summary();
    if (!summary.catalog.length) {
      return { ok: false, reason: "Add at least one product or service before downloading." };
    }
    const record = this.draft.storeRecord();
    const contact = record.contact.whatsapp ? `WhatsApp +${record.contact.whatsapp}` : record.contact.email ? `email ${record.contact.email}` : "";
    return {
      ok: true,
      name: record.name,
      file: `${record.slug}-storefront.zip`,
      items: record.catalog.length,
      ordersGoTo: contact || "Not set yet",
      ready: summary.readiness.ready,
      missing: summary.readiness.missing,
    };
  }

  /**
   * Download the storefront as a .zip.
   */
  async downloadStorefront(details = {}) {
    const check = this.checkDownload(details);
    if (!check.ok) {
      return check;
    }
    const record = this.draft.storeRecord();
    if (!HEADLESS) {
      const zip = await storefrontZip(new URL("kit/", HERE()), record, { repoUrl: this.directory.repo });
      const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
      const a = h("a", { href: url, download: check.file });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    this.lastDownload = { file: check.file, at: new Date().toISOString() };
    if (!HEADLESS) this.renderChecklist();
    return {
      ok: true,
      file: check.file,
      ready: check.ready,
      stillMissing: check.missing,
      next: check.ready ? undefined : `This is a draft: before publishing, finish ${check.missing.join(", ")}, then download again.`,
      publish: "The browser saved the file. To publish, unzip it and drag the folder onto Netlify Drop (https://app.netlify.com/drop); PUBLISH.txt inside explains other free hosts. Then list it on Main Street from the How it works page.",
    };
  }

  // ----- Navigation -----

  go(route) {
    const target = ROUTES.includes(route) ? route : "home";
    if (HEADLESS) {
      this.route = target;
      return;
    }
    const hash = target === "home" ? "#/" : `#/${target}`;
    if (location.hash !== hash) {
      history.replaceState(null, "", hash);
    }
    this.showRoute(target);
  }

  showRoute(route) {
    this.route = route;
    for (const section of document.querySelectorAll(".route")) {
      section.hidden = section.dataset.view !== route;
    }
    for (const link of document.querySelectorAll(".nav a")) {
      if (link.dataset.route === route) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    document.title = TITLES[route];
    document.body.dataset.route = route;
    if (route === "studio") this.sendPreview();
  }

  routeFromHash() {
    const name = location.hash.replace(/^#\/?/, "");
    if (name === "assistant") return null;
    return ROUTES.includes(name) ? name : "home";
  }

  // ----- Binding -----

  bind() {
    if (HEADLESS) return;
    const route = this.routeFromHash();
    this.showRoute(route || "home");
    window.addEventListener("hashchange", () => {
      const next = this.routeFromHash();
      if (next) {
        this.showRoute(next);
        $("view").focus({ preventScroll: true });
        window.scrollTo({ top: 0 });
      }
    });

    for (const tab of document.querySelectorAll('[role="tab"]')) {
      tab.addEventListener("click", () => this.selectTab(tab.id.replace("tab-", "")));
      tab.addEventListener("keydown", (e) => {
        const tabs = [...document.querySelectorAll('[role="tab"]')];
        const i = tabs.indexOf(tab);
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
          this.selectTab(next.id.replace("tab-", ""));
          next.focus();
        }
      });
    }

    $("currency-select").replaceChildren(...CURRENCIES.map((c) => h("option", { value: c }, c)));

    const business = $("panel-business");
    business.addEventListener("change", (e) => this.fromBusinessForm(e));
    business.addEventListener("input", debounce((e) => this.fromBusinessForm(e), 350));
    business.addEventListener("submit", (e) => e.preventDefault());
    for (const button of document.querySelectorAll("[data-starter]")) {
      button.addEventListener("click", () => {
        const kind = button.dataset.starter;
        if (this.draft.raw.name || this.draft.raw.catalog.length) {
          if (!window.confirm("Replace the current draft with this starting point?")) return;
        }
        this.startFrom(kind);
      });
    }

    $("add-item").addEventListener("submit", (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const data = new FormData(form);
      const result = this.addItems([{
        name: data.get("name"),
        price: data.get("price") === "" ? NaN : Number(data.get("price")),
        unit: data.get("unit"),
        category: data.get("category") || "General",
        leadTime: data.get("leadTime"),
        description: data.get("description"),
        priceFrom: data.get("priceFrom") === "on",
      }]);
      showError("add-error", result);
      if (result.ok) {
        form.reset();
        form.elements.name.focus();
      }
    });

    $("panel-hours").addEventListener("change", (e) => {
      const row = e.target.closest("tr");
      if (!row) return;
      const day = row.dataset.day;
      const closed = !row.querySelector('input[type="checkbox"]').checked;
      const [open, close] = [...row.querySelectorAll('input[type="time"]')].map((i) => i.value);
      const result = this.draft.setHours({ days: [day], open, close, closed });
      showError("hours-error", result);
      if (result.ok) this.afterManualChange();
      else this.renderHours();
    });

    const ordering = $("panel-ordering");
    ordering.addEventListener("change", () => this.fromOrderingForm());
    ordering.addEventListener("submit", (e) => e.preventDefault());

    $("btn-download").addEventListener("click", async () => {
      const button = $("btn-download");
      button.disabled = true;
      try {
        const result = await this.downloadStorefront({});
        if (!result.ok) {
          this.renderChecklist(result.reason);
        }
      } catch (error) {
        this.renderChecklist(`The download failed: ${error.message}`);
      } finally {
        button.disabled = false;
      }
    });
    $("btn-import").addEventListener("click", () => $("import-file").click());
    $("import-file").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const raw = JSON.parse(await file.text());
        this.change((d) => { d.replace({ ...raw, demo: false }); return { ok: true }; }, "business");
      } catch {
        this.renderChecklist("That file is not a store.json from Awning.");
      }
      e.target.value = "";
    });

    for (const button of document.querySelectorAll(".seg button")) {
      button.addEventListener("click", () => {
        for (const b of document.querySelectorAll(".seg button")) b.setAttribute("aria-pressed", String(b === button));
        $("frame-wrap").dataset.size = button.dataset.size;
      });
    }
    window.addEventListener("message", (event) => {
      if (event.origin === location.origin && event.data && event.data.type === "awning:preview-ready") {
        this.sendPreview();
      }
    });

    $("filters").addEventListener("submit", (e) => e.preventDefault());
    $("ms-query").addEventListener("input", debounce(() => this.fromFilters(), 150));
    for (const id of ["ms-category", "ms-country", "ms-open"]) {
      $(id).addEventListener("change", () => this.fromFilters());
    }
    if (this.directory.repo) {
      $("repo-link").href = this.directory.repo;
      $("listing-link").href = `${this.directory.repo.replace(/\/$/, "")}/issues/new?template=list-a-store.yml`;
    }
  }

  fromBusinessForm(e) {
    const form = $("panel-business");
    const field = e && e.target && e.target.name;
    const values = Object.fromEntries(new FormData(form));
    const fields = {};
    for (const key of ["name", "tagline", "category", "city", "country", "about", "currency"]) {
      fields[key] = values[key] || "";
    }
    if (values.timezone && (field !== "timezone" || e.type === "change")) {
      fields.timezone = values.timezone;
    }
    const result = this.draft.updateBusiness(fields);
    if (result.ok) this.afterManualChange();
  }

  fromOrderingForm() {
    const form = $("panel-ordering");
    const v = Object.fromEntries(new FormData(form));
    const contact = this.draft.setContact({ whatsapp: v.whatsapp || "", email: v.email || "", phone: v.phone || "", instagram: v.instagram || "", address: v.address || "" });
    const fulfil = contact.ok ? this.draft.setFulfilment({
      pickup: form.elements.pickup.checked,
      delivery: form.elements.delivery.checked,
      deliveryFee: v.deliveryFee || 0,
      minimumOrder: v.minimumOrder || 0,
      deliveryArea: v.deliveryArea || "",
      notes: v.notes || "",
    }) : contact;
    const business = fulfil.ok ? this.draft.updateBusiness({ payment: v.payment || "", policies: v.policies || "" }) : fulfil;
    showError("ordering-error", business);
    if (business.ok) this.afterManualChange();
  }

  afterManualChange() {
    saveDraft(globalThis.localStorage, this.draft);
    this.renderChecklist();
    this.renderCatalogCount();
    this.sendPreview();
  }

  fromFilters() {
    this.filters = {
      query: $("ms-query").value,
      category: $("ms-category").value,
      country: $("ms-country").value,
      openNow: $("ms-open").checked,
    };
    this.renderMainStreet();
  }

  selectTab(name) {
    if (HEADLESS) return;
    this.tab = name;
    for (const tab of document.querySelectorAll('[role="tab"]')) {
      const on = tab.id === `tab-${name}`;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      $(tab.getAttribute("aria-controls")).hidden = !on;
    }
  }

  // ----- Rendering -----

  renderAll() {
    if (HEADLESS) return;
    this.renderStudio();
    this.renderFacets();
    this.renderMainStreet();
    this.renderHome();
  }

  renderStudio() {
    if (HEADLESS) return;
    const s = this.draft.store;
    const raw = this.draft.raw;
    const b = $("panel-business").elements;
    for (const key of ["name", "tagline", "category", "city", "country", "about", "timezone"]) {
      if (document.activeElement !== b[key]) b[key].value = key === "name" ? raw.name : s[key] || "";
    }
    b.currency.value = CURRENCIES.includes(s.currency) ? s.currency : (b.currency.append(h("option", { value: s.currency }, s.currency)), s.currency);
    $("swatches").replaceChildren(...ACCENTS.map((color) => h("button", {
      type: "button",
      class: "swatch",
      style: `--c:${color}`,
      "aria-label": `Brand colour ${color}`,
      "aria-pressed": String(color.toLowerCase() === s.theme.accent.toLowerCase()),
      onclick: () => {
        this.draft.updateBusiness({ accent: color });
        this.afterManualChange();
        this.renderStudio();
      },
    })));

    const o = $("panel-ordering").elements;
    const values = {
      whatsapp: s.contact.whatsapp ? `+${s.contact.whatsapp}` : "",
      email: s.contact.email, phone: s.contact.phone, instagram: s.contact.instagram ? `@${s.contact.instagram}` : "",
      address: s.contact.address, deliveryFee: s.fulfilment.deliveryFee || "", minimumOrder: s.fulfilment.minimumOrder || "",
      deliveryArea: s.fulfilment.deliveryArea, notes: s.fulfilment.notes, payment: s.payment, policies: s.policies,
    };
    for (const [key, value] of Object.entries(values)) {
      if (document.activeElement !== o[key]) o[key].value = value ?? "";
    }
    o.pickup.checked = s.fulfilment.pickup;
    o.delivery.checked = s.fulfilment.delivery;

    this.renderHours();
    this.renderCatalog();
    this.renderChecklist();
    this.sendPreview();
  }

  renderHours() {
    const s = this.draft.store;
    $("hours-edit").replaceChildren(...core.DAYS.map((d) => {
      const slot = s.hours[d];
      return h("tr", { "data-day": d },
        h("th", { scope: "row" }, core.DAY_NAMES[d]),
        h("td", {}, h("label", { class: "check" }, h("input", { type: "checkbox", checked: Boolean(slot), "aria-label": `Open on ${core.DAY_NAMES[d]}` }), slot ? "Open" : "Closed")),
        h("td", {}, h("input", { type: "time", value: slot ? slot[0] : "09:00", disabled: !slot, "aria-label": `${core.DAY_NAMES[d]} opens` })),
        h("td", { class: "dash" }, "–"),
        h("td", {}, h("input", { type: "time", value: slot ? slot[1] : "18:00", disabled: !slot, "aria-label": `${core.DAY_NAMES[d]} closes` })),
      );
    }));
  }

  renderCatalog() {
    const s = this.draft.store;
    this.renderCatalogCount();
    const list = $("cat-list");
    if (!s.catalog.length) {
      list.replaceChildren(h("li", { class: "cat-empty" }, "No items yet. Add your first product or service below, or ask the assistant: \"Add jollof rice at 4,500 a plate\"."));
      return;
    }
    list.replaceChildren(...s.catalog.map((item) => {
      const pub = core.publicItem(s, item);
      return h("li", { class: "cat-row" + (item.available ? "" : " is-off") },
        h("div", { class: "cat-main" },
          h("b", {}, item.name),
          h("span", { class: "muted small" }, [item.category, item.leadTime ? `ready in ${item.leadTime}` : ""].filter(Boolean).join(" · ")),
        ),
        h("label", { class: "cat-price" }, h("span", { class: "visually-hidden" }, `Price of ${item.name}`),
          h("input", { type: "number", min: "0", step: "any", value: String(item.price), onchange: (e) => this.manualItem(item.id, { price: Number(e.target.value) }) })),
        h("span", { class: "cat-ptext muted small" }, pub.priceText),
        h("label", { class: "check small" }, h("input", { type: "checkbox", checked: item.available, onchange: (e) => this.manualItem(item.id, { available: e.target.checked }) }), "Available"),
        h("button", { type: "button", class: "btn btn-quiet btn-sm", "aria-label": `Remove ${item.name}`, onclick: () => { this.draft.removeItem(item.id); this.afterManualChange(); this.renderCatalog(); } }, "Remove"),
      );
    }));
  }

  manualItem(id, changes) {
    const result = this.draft.updateItem(id, changes);
    if (result.ok) {
      this.afterManualChange();
      this.renderCatalog();
    }
  }

  renderCatalogCount() {
    $("catalog-count").textContent = String(this.draft.store.catalog.length);
  }

  renderChecklist(message) {
    if (HEADLESS) return;
    const { readiness: r } = this.draft.summary();
    const pill = $("ready-pill");
    pill.textContent = r.ready ? "Ready to publish" : `${r.missing.length} to finish`;
    pill.className = "ready-pill " + (r.ready ? "is-ready" : "is-todo");
    const total = 7;
    const done = total - r.missing.length;
    const box = $("checklist");
    // replaceChildren() would print a null part as the word "null".
    box.replaceChildren(...[
      h("div", { class: "check-head" },
        h("b", {}, r.ready ? "Your storefront is ready" : "Finish your storefront"),
        h("span", { class: "muted small" }, `${done} of ${total}`),
      ),
      h("div", { class: "meter", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(total), "aria-valuenow": String(done), "aria-label": "Storefront completeness" }, h("span", { style: `width:${Math.round((done / total) * 100)}%` })),
      message ? h("p", { class: "form-error" }, message) : null,
      r.missing.length ? h("ul", { class: "todo" }, ...r.missing.map((m) => h("li", {}, m))) : null,
      r.tips.length ? h("ul", { class: "tips" }, ...r.tips.map((m) => h("li", {}, m))) : null,
      this.lastDownload ? h("p", { class: "done-note" }, `Downloaded ${this.lastDownload.file}. Next: publish it, as How it works explains.`) : null,
    ].filter(Boolean));
    $("preview-url").textContent = `${this.draft.store.slug}.netlify.app`;
  }

  /** Send the draft to the preview. One sent too early is lost, and the preview asks again when it is ready. */
  sendPreview() {
    if (HEADLESS) return;
    const frame = $("preview");
    frame.contentWindow?.postMessage({ type: "awning:preview", store: { ...this.draft.storeRecord(), demo: false } }, location.origin);
  }

  renderFacets() {
    const facets = directoryFacets(this.directory.stores);
    $("ms-category").replaceChildren(h("option", { value: "" }, "All categories"), ...facets.categories.map((c) => h("option", { value: c }, c)));
    $("ms-country").replaceChildren(h("option", { value: "" }, "All countries"), ...facets.countries.map((c) => h("option", { value: c }, c)));
  }

  renderMainStreet() {
    if (HEADLESS) return;
    $("ms-query").value = this.filters.query;
    $("ms-category").value = this.filters.category;
    $("ms-country").value = this.filters.country;
    $("ms-open").checked = this.filters.openNow;
    const found = this.searchStorefronts(this.filters);
    $("ms-count").textContent = `${found.count} ${found.count === 1 ? "store" : "stores"}${this.filters.query ? ` for "${this.filters.query}"` : ""}`;
    $("ms-grid").replaceChildren(...(found.count ? found.stores.map((s) => this.storeCard(s)) : [h("p", { class: "muted" }, "No store matches. Try fewer words, or clear the filters.")]));
  }

  renderHome() {
    const picks = this.searchStorefronts({}).stores.slice(0, 3);
    $("home-stores").replaceChildren(...picks.map((s) => this.storeCard(s)));
  }

  storeCard(s) {
    const entry = this.directory.stores.find((e) => e.slug === s.slug) || {};
    return h("article", { class: "store-card", style: `--c:${entry.accent || "#0F5C55"}` },
      h("div", { class: "store-card-top" },
        h("span", { class: "store-mono", "aria-hidden": "true" }, monogram(s.name)),
        h("span", { class: "store-open " + (s.openNow ? "is-open" : "is-closed") }, s.openNow ? "Open now" : "Closed"),
      ),
      h("h3", {}, s.name),
      h("p", { class: "store-meta" }, `${s.category} · ${s.location}`),
      h("p", { class: "store-tag" }, s.tagline),
      s.highlights && s.highlights.length ? h("ul", { class: "store-hl" }, ...s.highlights.map((x) => h("li", {}, x))) : null,
      h("div", { class: "store-card-foot" },
        h("a", { class: "btn btn-ghost btn-sm", href: s.page, target: "_blank", rel: "noopener" }, "Visit store"),
        h("code", { class: "store-net", title: "This store's agent network" }, "/storefront"),
      ),
    );
  }
}

function monogram(name) {
  const words = String(name).replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  return (words.slice(0, 2).map((w) => w[0]).join("") || "A").toUpperCase();
}

function showError(id, result) {
  const el = $(id);
  if (!el) return;
  el.hidden = result.ok;
  el.textContent = result.ok ? "" : result.reason;
}

function debounce(fn, ms) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

async function loadDirectory() {
  if (HEADLESS) {
    return structuredClone(globalThis.AWNING_TEST_DIRECTORY);
  }
  try {
    const response = await fetch(new URL("../directory.json", import.meta.url), { cache: "no-cache" });
    if (!response.ok) throw new Error(String(response.status));
    return await response.json();
  } catch (error) {
    console.error("Main Street could not load", error);
    return { stores: [] };
  }
}

/**
 * The page object holder. site-actions.js and site.js import this class.
 */
export class App {
  static page = null;
}

App.page = new AwningPage(await loadDirectory());

// The floating button leads to the assistant, so it hides while the assistant is on
// screen. Otherwise it would cover the chat's own buttons on a phone.
if (!HEADLESS && "IntersectionObserver" in globalThis) {
  const button = document.querySelector(".dock-fab");
  new IntersectionObserver(([entry]) => { button.hidden = entry.isIntersecting; })
    .observe(document.getElementById("assistant"));
}
