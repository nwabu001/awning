// The storefront page. It loads store.json, renders the page and keeps the cart.
// App.page is the one object the page's own buttons, the assistant's site actions
// (site-actions.js) and the confirmation dialog (site.js) all use.
import * as core from "./store-core.js";

// Tests set globalThis.AWNING_TEST_STORE before importing this module: the page object
// then runs headless, with the same operations and no DOM.
const HEADLESS = Boolean(globalThis.AWNING_TEST_STORE);
const PREVIEW = !HEADLESS && new URLSearchParams(location.search).has("preview");
const HERE = () => (globalThis.location ? location.href : "http://localhost:8080/");

/**
 * Create an element with attributes and children, without parsing HTML.
 */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) {
      continue;
    }
    if (key === "class") {
      el.className = value;
    } else if (key.startsWith("on")) {
      el.addEventListener(key.slice(2), value);
    } else {
      el.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false) {
      el.append(child instanceof Node ? child : String(child));
    }
  }
  return el;
}

const $ = (id) => document.getElementById(id);

/**
 * The storefront page object.
 */
class StorefrontPage {
  constructor(store) {
    this.setStore(store);
    this.query = "";
    this.category = "";
    this.lastOrder = null;
    this.bind();
  }

  /**
   * Replace the store, as on first load or when Awning Studio sends a new preview.
   *
   * :param raw: A store record.
   */
  setStore(raw) {
    this.store = core.normalizeStore(raw);
    this.cart = new core.Cart(this.store);
    this.render();
  }

  // ----- Operations: the page, the assistant and the tests call these. -----

  /**
   * Read the store's public facts and this visitor's cart.
   *
   * :return: Plain data.
   */
  getState() {
    return {
      business: core.businessProfile(this.store, this.pageUrl()),
      cart: this.cart.summary(),
      lastOrder: this.lastOrder,
    };
  }

  /**
   * Search the catalog.
   *
   * :param options: {query, category, maxPrice, includeUnavailable}
   * :return: Matching items.
   */
  searchCatalog(options = {}) {
    return core.searchCatalog(this.store, options);
  }

  /**
   * The ids of every catalog item, for the actions' enum.
   */
  catalogIds() {
    return this.store.catalog.map((i) => i.id);
  }

  /**
   * Add an item to the cart.
   *
   * :return: The cart, or {ok: false, reason}.
   */
  addToCart(id, quantity = 1) {
    const result = this.cart.add(id, quantity);
    if (!result.ok) {
      return result;
    }
    this.renderCart();
    this.flashCart();
    return { ok: true, cart: this.cart.summary() };
  }

  /**
   * Set the quantity of an item in the cart. 0 takes it out.
   *
   * :return: The cart, or {ok: false, reason}.
   */
  setQuantity(id, quantity) {
    const result = this.cart.set(id, quantity);
    if (!result.ok) {
      return result;
    }
    this.renderCart();
    return { ok: true, cart: this.cart.summary() };
  }

  /**
   * Check an order without sending it.
   *
   * :param details: {customerName, fulfilment, address, note, expectedVersion}
   * :return: The order summary, or {ok: false, reason, field}.
   */
  checkOrder(details) {
    return core.checkOrder(this.store, this.cart, details);
  }

  /**
   * Send the order to the business: open WhatsApp (or email) with the order written out.
   * The customer then presses Send in WhatsApp. A sample store shows the message instead.
   *
   * :param details: {customerName, fulfilment, address, note, expectedVersion}
   * :return: A receipt, or {ok: false, reason, field}.
   */
  sendOrder(details) {
    const order = this.checkOrder(details);
    if (!order.ok) {
      return order;
    }
    const reference = core.orderReference();
    const message = core.orderMessage(this.store, order, reference);
    const link = core.orderLink(this.store, order, message);
    let opened = false;
    if (HEADLESS) {
      opened = !this.store.demo;
    } else if (this.store.demo) {
      $("sf-demo-message").textContent = message;
      try {
        $("sf-demo-dialog").showModal();
      } catch {
        // A dialog that is already open stays open.
      }
    } else {
      // "noopener" would make window.open return null even when it opens, so open the
      // window first, cut its link back to this page, then send it to the order link.
      const win = window.open("about:blank", "_blank");
      if (win) {
        win.opener = null;
        win.location.href = link;
        opened = true;
      }
    }
    this.lastOrder = {
      reference,
      channel: order.channelLabel,
      items: order.lines.map((l) => `${l.quantity} × ${l.name}`),
      total: order.totalText,
      fulfilment: order.fulfilment,
      preparedAt: new Date().toISOString(),
      sampleStore: this.store.demo,
    };
    this.lastOrderLink = this.store.demo ? "" : link;
    this.cart.clear();
    this.renderCart();
    this.renderReceipt();
    return {
      ok: true,
      reference,
      channel: order.channelLabel,
      total: order.totalText,
      sent: false,
      next: this.store.demo
        ? "This is a sample store, so nothing was sent. The page shows the message a real store would get."
        : opened
          ? `${order.channelLabel} opened with the order written out. The customer presses Send there, and the business confirms the order and payment.`
          : `The browser blocked the new window. The customer can press "Open ${order.channelLabel}" in the order panel on the page.`,
    };
  }

  // ----- Rendering -----

  pageUrl() {
    return new URL("./", HERE()).href;
  }

  networkUrl() {
    return new URL("./storefront", HERE()).href;
  }

  bind() {
    if (HEADLESS) return;
    $("sf-search").addEventListener("input", (e) => {
      this.query = e.target.value;
      this.renderItems();
    });
    const form = $("sf-checkout");
    form.addEventListener("change", () => this.renderFulfilment());
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const data = new FormData(form);
      const result = this.sendOrder({
        customerName: data.get("customerName") || "",
        fulfilment: data.get("fulfilment") || "",
        address: data.get("address") || "",
        note: data.get("note") || "",
      });
      const error = $("sf-error");
      if (!result.ok) {
        error.textContent = result.reason;
        error.hidden = false;
        const field = form.elements[result.field];
        if (field && field.focus) field.focus();
      } else {
        error.hidden = true;
        form.reset();
      }
    });
    if (PREVIEW) {
      window.addEventListener("message", (event) => {
        if (event.origin !== location.origin || !event.data || event.data.type !== "awning:preview") {
          return;
        }
        this.setStore(event.data.store);
      });
      window.parent?.postMessage({ type: "awning:preview-ready" }, location.origin);
    }
  }

  render() {
    if (HEADLESS) return;
    const s = this.store;
    const status = core.openStatus(s);
    document.title = `${s.name}${s.tagline ? " · " + s.tagline : ""}`;
    document.documentElement.style.setProperty("--accent", s.theme.accent);
    document.documentElement.lang = (s.locale || "en").split("-")[0];
    $("sf-monogram").textContent = monogram(s.name);
    $("sf-name").textContent = s.name;
    $("sf-sub").textContent = [s.category, s.city].filter(Boolean).join(" · ");
    $("assistant-store").textContent = s.name;
    const badge = $("sf-status");
    badge.hidden = !core.DAYS.some((d) => s.hours[d]);
    badge.textContent = status.label;
    badge.className = "sf-status " + (status.open ? "is-open" : "is-closed");
    const wa = $("sf-whatsapp");
    wa.hidden = !s.contact.whatsapp;
    if (s.contact.whatsapp) {
      wa.href = s.demo ? "#cart" : `https://wa.me/${s.contact.whatsapp}`;
      if (s.demo) wa.removeAttribute("target");
    }
    const call = $("sf-call");
    call.hidden = !s.contact.phone || s.demo;
    if (s.contact.phone) call.href = `tel:${s.contact.phone.replace(/[^\d+]/g, "")}`;
    $("sf-demo-banner").hidden = !s.demo;
    $("sf-eyebrow").textContent = [s.category, [s.city, s.country].filter(Boolean).join(", ")].filter(Boolean).join(" — ");
    $("sf-tagline").textContent = s.tagline || s.name;
    $("sf-about").textContent = s.about;
    const facts = $("sf-facts");
    facts.replaceChildren(
      ...[
        s.fulfilment.pickup ? "Pickup" : null,
        s.fulfilment.delivery ? `Delivery${s.fulfilment.deliveryArea ? " · " + s.fulfilment.deliveryArea : ""}` : null,
        s.contact.whatsapp ? "Orders on WhatsApp" : s.contact.email ? "Orders by email" : null,
        s.payment ? s.payment : null,
      ].filter(Boolean).map((t) => h("li", {}, t)),
    );
    const today = s.hours[status.day];
    $("sf-today").textContent = today ? `${today[0]} – ${today[1]}` : "Closed today";
    $("sf-glance").replaceChildren(...[
      ["Status", status.label],
      s.fulfilment.delivery ? ["Delivery", s.fulfilment.deliveryFee ? core.formatMoney(s, s.fulfilment.deliveryFee) : "Free"] : ["Delivery", "Pickup only"],
      s.fulfilment.minimumOrder ? ["Minimum order", core.formatMoney(s, s.fulfilment.minimumOrder)] : null,
      ["Items", String(s.catalog.filter((i) => i.available).length)],
    ].filter(Boolean).map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v))));
    $("sf-network-url").textContent = this.networkUrl();
    this.renderChips();
    this.renderItems();
    this.renderCart();
    this.renderInfo(status);
    this.renderReceipt();
  }

  renderChips() {
    const cats = core.categories(this.store);
    const chips = $("sf-chips");
    if (!cats.includes(this.category)) this.category = "";
    const make = (label, value) => h("button", {
      type: "button",
      class: "chip" + (this.category === value ? " is-active" : ""),
      "aria-pressed": this.category === value ? "true" : "false",
      onclick: () => {
        this.category = value;
        this.renderChips();
        this.renderItems();
      },
    }, label);
    chips.replaceChildren(make("All", ""), ...cats.map((c) => make(c, c)));
    chips.hidden = cats.length < 2;
  }

  renderItems() {
    const { items } = this.searchCatalog({ query: this.query, category: this.category, includeUnavailable: true, limit: 100 });
    const grid = $("sf-items");
    if (!items.length) {
      grid.replaceChildren(h("p", { class: "sf-empty" }, this.store.catalog.length ? "Nothing matches that search." : "No products yet."));
      return;
    }
    grid.replaceChildren(...items.map((item) => h("article", { class: "sf-item" + (item.available ? "" : " is-off") },
      h("div", { class: "sf-item-top" },
        h("span", { class: "sf-item-cat" }, item.category),
        item.available ? null : h("span", { class: "sf-tag-off" }, "Unavailable"),
      ),
      h("h3", {}, item.name),
      item.description ? h("p", {}, item.description) : null,
      item.leadTime ? h("p", { class: "sf-lead" }, `Ready in ${item.leadTime}`) : null,
      h("div", { class: "sf-item-foot" },
        h("span", { class: "sf-price" }, item.priceText),
        h("button", {
          type: "button",
          class: "btn btn-sm btn-add",
          disabled: !item.available,
          "aria-label": `Add ${item.name} to your order`,
          onclick: () => this.addToCart(item.id, 1),
        }, "Add"),
      ),
    )));
  }

  renderCart() {
    if (HEADLESS) return;
    const sum = this.cart.summary();
    $("sf-count").textContent = `${sum.itemCount} item${sum.itemCount === 1 ? "" : "s"}`;
    $("sf-empty").hidden = sum.lines.length > 0;
    $("sf-lines").replaceChildren(...sum.lines.map((line) => h("li", {},
      h("div", { class: "sf-line-name" }, line.name, h("span", {}, line.lineTotalText)),
      h("div", { class: "sf-qty" },
        h("button", { type: "button", "aria-label": `One fewer ${line.name}`, onclick: () => this.setQuantity(line.id, line.quantity - 1) }, "−"),
        h("span", { "aria-live": "polite" }, String(line.quantity)),
        h("button", { type: "button", "aria-label": `One more ${line.name}`, onclick: () => this.setQuantity(line.id, line.quantity + 1) }, "+"),
      ),
    )));
    $("sf-totals").hidden = !sum.lines.length;
    $("sf-checkout").hidden = !sum.lines.length;
    $("sf-subtotal").textContent = sum.subtotalText;
    this.renderFulfilment();
    const channel = this.store.contact.whatsapp ? "WhatsApp" : this.store.contact.email ? "email" : "";
    $("sf-send").textContent = channel ? `Send order on ${channel}` : "Ordering not set up";
    $("sf-send").disabled = !channel;
    $("sf-fine").textContent = channel
      ? `${channel} opens with your order written out. ${this.store.name} confirms it and how to pay.`
      : "";
  }

  renderFulfilment() {
    const s = this.store;
    const form = $("sf-checkout");
    const radios = form.querySelectorAll('input[name="fulfilment"]');
    radios[0].closest("label").hidden = !s.fulfilment.pickup;
    radios[1].closest("label").hidden = !s.fulfilment.delivery;
    const choice = new FormData(form).get("fulfilment");
    const delivery = choice === "delivery";
    $("sf-address-label").hidden = !delivery;
    const sum = this.cart.summary();
    const fee = delivery ? s.fulfilment.deliveryFee : 0;
    $("sf-fee-row").hidden = !delivery;
    $("sf-fee").textContent = core.formatMoney(s, fee);
    $("sf-total").textContent = (sum.isEstimate ? "from " : "") + core.formatMoney(s, sum.subtotal + fee);
  }

  renderReceipt() {
    if (HEADLESS) return;
    const box = $("sf-receipt");
    if (!this.lastOrder) {
      box.hidden = true;
      return;
    }
    const o = this.lastOrder;
    box.hidden = false;
    box.replaceChildren(
      h("p", { class: "sf-receipt-title" }, `Order ${o.reference} prepared`),
      h("p", {}, `${o.items.join(", ")} · ${o.total}`),
      this.lastOrderLink
        ? h("a", { class: "btn btn-ghost btn-block", href: this.lastOrderLink, target: "_blank", rel: "noopener" }, `Open ${o.channel}`)
        : h("p", { class: "sf-fine" }, "Sample store: nothing was sent."),
    );
  }

  renderInfo(status) {
    const s = this.store;
    $("sf-hours").replaceChildren(...core.DAYS.map((d) => h("tr", { class: d === status.day ? "is-today" : "" },
      h("th", { scope: "row" }, core.DAY_NAMES[d]),
      h("td", {}, s.hours[d] ? `${s.hours[d][0]} – ${s.hours[d][1]}` : "Closed"),
    )));
    $("sf-tz").textContent = `Times are in ${s.timezone.replace(/_/g, " ")}. Local time now: ${status.localTime}.`;
    const ordering = [
      ["Pickup", s.fulfilment.pickup ? "Yes" : "No"],
      ["Delivery", s.fulfilment.delivery ? `${s.fulfilment.deliveryArea || "Yes"}${s.fulfilment.deliveryFee ? " · " + core.formatMoney(s, s.fulfilment.deliveryFee) : ""}` : "No"],
      s.fulfilment.minimumOrder ? ["Minimum order", core.formatMoney(s, s.fulfilment.minimumOrder)] : null,
      s.payment ? ["Payment", s.payment] : null,
      s.fulfilment.notes ? ["Notes", s.fulfilment.notes] : null,
      s.policies ? ["Policies", s.policies] : null,
    ].filter(Boolean);
    $("sf-ordering").replaceChildren(...ordering.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
    const contact = [
      s.contact.address ? ["Address", s.contact.address] : null,
      s.contact.mapUrl ? ["Map", h("a", { href: s.contact.mapUrl, target: "_blank", rel: "noopener" }, "Open the map")] : null,
      s.contact.phone ? ["Phone", s.contact.phone] : null,
      s.contact.whatsapp ? ["WhatsApp", `+${s.contact.whatsapp}`] : null,
      s.contact.email ? ["Email", s.contact.email] : null,
      s.contact.instagram ? ["Instagram", h("a", { href: `https://instagram.com/${s.contact.instagram}`, target: "_blank", rel: "noopener" }, `@${s.contact.instagram}`)] : null,
    ].filter(Boolean);
    $("sf-contact").replaceChildren(...contact.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
  }

  flashCart() {
    if (HEADLESS) return;
    const cart = $("cart");
    cart.classList.remove("is-flash");
    void cart.offsetWidth;
    cart.classList.add("is-flash");
  }
}

function monogram(name) {
  const words = String(name).replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  return (words.slice(0, 2).map((w) => w[0]).join("") || "A").toUpperCase();
}

async function loadStore() {
  if (HEADLESS) {
    return structuredClone(globalThis.AWNING_TEST_STORE);
  }
  if (PREVIEW) {
    return { name: "Your business", tagline: "Your tagline", catalog: [] };
  }
  const response = await fetch(new URL("./store.json", import.meta.url), { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`store.json answered ${response.status}`);
  }
  return response.json();
}

/**
 * The page object holder. site-actions.js and site.js import this class.
 */
export class App {
  static page = null;
  static preview = PREVIEW;
}

try {
  App.page = new StorefrontPage(await loadStore());
} catch (error) {
  console.error("The store could not load", error);
  document.getElementById("sf-name").textContent = "This store could not load";
  App.page = new StorefrontPage({});
}
