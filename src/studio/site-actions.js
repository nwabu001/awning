// Registers Awning's own operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Every action wraps a method of App.page, the same object the page's own controls use.
import { App } from "./js/app.js";

const HHMM = { type: "string", minLength: 5, maxLength: 5 };

const ITEM = {
  type: "object",
  additionalProperties: false,
  required: ["name", "price"],
  properties: {
    name: { type: "string", minLength: 1, maxLength: 80, description: "What the item or service is called." },
    price: { type: "number", minimum: 0, description: "Price in the store's currency, as a plain number. 0 for free." },
    priceFrom: { type: "boolean", description: "True when the price is a starting price (\"from\")." },
    unit: { type: "string", maxLength: 30, description: "What the price is for, such as plate, kg or session. Optional." },
    category: { type: "string", maxLength: 40, description: "A group for the item, such as Soups or Repairs. Optional." },
    description: { type: "string", maxLength: 400, description: "One or two plain sentences. Optional." },
    leadTime: { type: "string", maxLength: 60, description: "How long it takes, such as '30 minutes' or '3 days'. Optional." },
  },
};

class SiteActions {
  static registerActions(actions) {
    for (const action of [
      SiteActions.getDraft(),
      SiteActions.updateBusiness(),
      SiteActions.setContact(),
      SiteActions.setHours(),
      SiteActions.setFulfilment(),
      SiteActions.addItems(),
      SiteActions.updateItem(),
      SiteActions.downloadStorefront(),
      SiteActions.searchStorefronts(),
      SiteActions.showStorefronts(),
      SiteActions.getGuide(),
    ]) {
      actions.register(action);
    }
  }

  static getDraft() {
    return {
      name: "get_draft",
      description: "Read the storefront draft in the Studio: business details, contact, hours, pickup and delivery, catalog items with their ids and prices, its version, and readiness (what is still missing before it can be downloaded). Call it before describing or changing the draft, and again in each turn that needs it: the owner can also edit the Studio by hand.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getDraft(),
    };
  }

  static updateBusiness() {
    return {
      name: "update_business",
      description: "Change the business's details in the draft. Only the fields given change. Use only facts the owner told you; never invent details. Returns the new draft or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string", maxLength: 80, description: "The business name." },
          tagline: { type: "string", maxLength: 140, description: "One short line about the business." },
          category: { type: "string", maxLength: 60, description: "Kind of business, such as 'Restaurant & catering' or 'Tailoring & fashion'." },
          city: { type: "string", maxLength: 60, description: "City or area, such as 'Yaba, Lagos'." },
          country: { type: "string", maxLength: 60, description: "Country name." },
          about: { type: "string", maxLength: 1200, description: "A few sentences on what the business does." },
          currency: { type: "string", minLength: 3, maxLength: 3, description: "Three-letter currency code, such as NGN, GHS, KES or USD." },
          timezone: { type: "string", maxLength: 60, description: "IANA time zone, such as Africa/Lagos." },
          payment: { type: "string", maxLength: 300, description: "How customers pay, in the owner's words, such as 'Bank transfer or cash on pickup'. Never account numbers." },
          policies: { type: "string", maxLength: 600, description: "Deposits, returns or notice needed, in the owner's words." },
          accent: { type: "string", minLength: 7, maxLength: 7, description: "Brand colour as a hex code." },
        },
      },
      execute: (args) => App.page.updateBusiness(args),
    };
  }

  static setContact() {
    return {
      name: "set_contact",
      description: "Set where orders and calls go. Orders need a WhatsApp number (with country code) or an email. Only the fields given change. Use only what the owner told you.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          whatsapp: { type: "string", maxLength: 24, description: "WhatsApp number with country code, such as +234 803 123 4567. Empty removes it." },
          email: { type: "string", maxLength: 120, description: "Email for orders. Empty removes it." },
          phone: { type: "string", maxLength: 24, description: "Phone for calls. Optional." },
          instagram: { type: "string", maxLength: 60, description: "Instagram handle. Optional." },
          address: { type: "string", maxLength: 200, description: "Street address for pickup. Optional." },
        },
      },
      execute: (args) => App.page.setContact(args),
    };
  }

  static setHours() {
    return {
      name: "set_hours",
      description: "Set opening hours for some days, in the business's time zone and 24-hour time. Call it once for each group of days with the same hours. closed true marks the days closed.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["days"],
        properties: {
          days: {
            type: "array",
            minItems: 1,
            maxItems: 7,
            items: { type: "string", enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun", "weekdays", "weekend", "every day"] },
            description: "Days to set.",
          },
          open: { ...HHMM, description: "Opening time, such as 08:00. Leave out when closed." },
          close: { ...HHMM, description: "Closing time, such as 20:00. Leave out when closed." },
          closed: { type: "boolean", description: "True to mark these days closed." },
        },
      },
      execute: (args) => App.page.setHours(args),
    };
  }

  static setFulfilment() {
    return {
      name: "set_fulfilment",
      description: "Set pickup and delivery: whether each is offered, the delivery fee, a minimum order, the delivery area and ordering notes. Amounts are plain numbers in the store's currency. Only the fields given change.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          pickup: { type: "boolean", description: "Customers can pick up." },
          delivery: { type: "boolean", description: "The business delivers." },
          deliveryFee: { type: "number", minimum: 0, description: "Delivery fee." },
          minimumOrder: { type: "number", minimum: 0, description: "Smallest order accepted. 0 for none." },
          deliveryArea: { type: "string", maxLength: 200, description: "Where the business delivers." },
          notes: { type: "string", maxLength: 300, description: "Ordering notes, such as cut-off times." },
        },
      },
      execute: (args) => App.page.setFulfilment(args),
    };
  }

  static addItems() {
    return {
      name: "add_items",
      description: "Add products or services to the draft catalog, up to 20 at a time. Each needs a name and a price the owner gave. Returns the names added and the new draft, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["items"],
        properties: { items: { type: "array", minItems: 1, maxItems: 20, items: ITEM } },
      },
      execute: (args) => App.page.addItems(args.items),
    };
  }

  static updateItem() {
    return {
      name: "update_item",
      description: "Change or remove one catalog item, by its id from get_draft. Only the fields given change. remove true takes it out of the catalog; available false keeps it but marks it unavailable.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: {
          id: { type: "string", minLength: 1, maxLength: 80, description: "Item id from get_draft." },
          name: ITEM.properties.name,
          price: ITEM.properties.price,
          priceFrom: ITEM.properties.priceFrom,
          unit: ITEM.properties.unit,
          category: ITEM.properties.category,
          description: ITEM.properties.description,
          leadTime: ITEM.properties.leadTime,
          available: { type: "boolean", description: "False marks it unavailable for now." },
          remove: { type: "boolean", description: "True removes the item." },
        },
      },
      execute: ({ id, remove, ...changes }) => (remove ? App.page.removeItem(id) : App.page.updateItem(id, changes)),
    };
  }

  static downloadStorefront() {
    return {
      name: "download_storefront",
      description: "Download the finished storefront as a .zip file in the owner's browser, ready to publish. Call it only when the owner asks to download. If get_draft shows readiness.ready false, tell the owner what is missing first; download a draft only if they still want it. In the turn you call it, first call website_get_draft and wait for its result, and pass its version. The browser asks the owner to confirm. It publishes nothing.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["expectedVersion"],
        properties: {
          expectedVersion: { type: "integer", minimum: 0, description: "version from website_get_draft read in this same turn." },
        },
      },
      execute: (args) => App.page.downloadStorefront(args),
    };
  }

  static searchStorefronts() {
    return {
      name: "search_storefronts",
      description: "Search Main Street, the directory of open agentic storefronts: by words (what they sell, name, place), category, country and whether they are open now. Returns each store's name, location, open status, highlights, page and its assistant's tool name. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: { type: "string", maxLength: 100, description: "Words to look for, such as 'jollof' or 'bike repair'. Empty lists all." },
          category: { type: "string", maxLength: 60, description: "Exact category name. Optional." },
          country: { type: "string", maxLength: 60, description: "Country name. Optional." },
          openNow: { type: "boolean", description: "Only stores open right now." },
        },
      },
      execute: (args) => App.page.searchStorefronts(args),
    };
  }

  static showStorefronts() {
    return {
      name: "show_storefronts",
      description: "Open Main Street on the page with these filters, so the visitor sees the stores. Use after search_storefronts when showing the stores helps.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: { type: "string", maxLength: 100, description: "Search words." },
          category: { type: "string", maxLength: 60, description: "Exact category name. Optional." },
          country: { type: "string", maxLength: 60, description: "Country name. Optional." },
          openNow: { type: "boolean", description: "Only stores open now." },
        },
      },
      execute: (args) => App.page.showStorefronts(args),
    };
  }

  static getGuide() {
    return {
      name: "get_guide",
      description: "Read Awning's own facts: what it is, the steps to build, download, publish and list a storefront, costs, how orders work, privacy and what Awning cannot do. Call it before answering questions about Awning.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getGuide(),
    };
  }
}

export const registerActions = SiteActions.registerActions;
