// Registers this storefront's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Every action wraps a method of App.page, the same object the page's own buttons use.
import { App } from "./app.js";

const ORDER_DETAILS = {
  customerName: {
    type: "string",
    minLength: 1,
    maxLength: 80,
    description: "The name the visitor gave for the order.",
  },
  fulfilment: {
    type: "string",
    enum: ["pickup", "delivery"],
    description: "Pickup or delivery, as the visitor chose. Only what get_store says the store offers.",
  },
  address: {
    type: "string",
    maxLength: 200,
    description: "The delivery address the visitor gave. Leave empty for pickup.",
  },
  note: {
    type: "string",
    maxLength: 300,
    description: "Anything the visitor wants the business to know, such as a date needed, size or colour. Optional.",
  },
  expectedVersion: {
    type: "integer",
    minimum: 0,
    description: "cart.version from website_get_store read in this same turn.",
  },
};

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getStore());
    actions.register(SiteActions.search());
    actions.register(SiteActions.addToCart());
    actions.register(SiteActions.setQuantity());
    actions.register(SiteActions.checkOrder());
    actions.register(SiteActions.sendOrder());
  }

  static idSchema(description) {
    const ids = App.page.catalogIds();
    return ids.length
      ? { type: "string", enum: ids, description }
      : { type: "string", minLength: 1, maxLength: 60, description };
  }

  static getStore() {
    return {
      name: "get_store",
      description: "Read this business's public facts (what it sells, location, opening hours and whether it is open now, pickup and delivery, fees, payment, contact) and the visitor's current cart with its version. Call it before answering about the business or the cart, and again in each turn that needs it: the visitor can also use the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static search() {
    return {
      name: "search_catalog",
      description: "Search the catalog of products and services, with prices, units, lead times and availability. Call it before naming any item or price. Leave query empty to list everything.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: { type: "string", maxLength: 100, description: "Words to look for, such as 'jollof' or 'agbada'. Empty lists all." },
          category: { type: "string", maxLength: 40, description: "A category name from get_store, to list only that category. Optional." },
          maxPrice: { type: "number", minimum: 0, description: "Only items at or under this price, in the store's currency. Optional." },
        },
      },
      execute: (args) => App.page.searchCatalog({ query: args.query, category: args.category, maxPrice: args.maxPrice }),
    };
  }

  static addToCart() {
    return {
      name: "add_to_cart",
      description: "Call it only when the visitor asks to add something. Adds a quantity of one item, by id from search_catalog, to the cart on the page, keeping what is there. Returns the cart with its new version, or ok false with a reason. Sends nothing to the business.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id", "quantity"],
        properties: {
          id: SiteActions.idSchema("Item id from search_catalog."),
          quantity: { type: "integer", minimum: 1, maximum: 99, description: "How many to add." },
        },
      },
      execute: (args) => App.page.addToCart(args.id, args.quantity),
    };
  }

  static setQuantity() {
    return {
      name: "set_cart_quantity",
      description: "Call it only when the visitor asks to change or take out an item already in the cart. Sets its quantity; 0 takes it out. Returns the cart with its new version, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id", "quantity"],
        properties: {
          id: SiteActions.idSchema("Item id from the cart in get_store."),
          quantity: { type: "integer", minimum: 0, maximum: 99, description: "The new quantity. 0 takes it out." },
        },
      },
      execute: (args) => App.page.setQuantity(args.id, args.quantity),
    };
  }

  static checkOrder() {
    return {
      name: "check_order",
      description: "Check an order for the current cart without sending it: returns the items, delivery fee and total, or ok false with what is missing. Call it before send_order, in the same turn as get_store.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: ORDER_DETAILS,
      },
      execute: (args) => App.page.checkOrder(args),
    };
  }

  static sendOrder() {
    return {
      name: "send_order",
      description: "Send the current cart as an order to the business: it opens WhatsApp (or email) with the order written out, and the visitor presses Send there. Needs the visitor's name and pickup or delivery (with an address for delivery). In the turn you call it, first call website_get_store and wait for its result, and pass its cart.version. The browser asks the visitor to confirm. Returns an order reference. The business confirms the order and payment itself.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["customerName", "fulfilment", "expectedVersion"],
        properties: ORDER_DETAILS,
      },
      execute: (args) => App.page.sendOrder(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
