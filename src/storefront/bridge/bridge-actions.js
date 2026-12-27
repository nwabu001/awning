// The reads this storefront shares with other agent sites, through its action bridge.
// When another site's assistant (such as the Main Street concierge) asks this store, the
// bridge runs these in a hidden frame on this store's origin, with this store's own code
// and store.json. Nothing here sees the page or a visitor's cart.
import * as core from "../store-core.js";

class BridgeActions {
  /**
   * Every site on the web. Both reads return only what the public storefront page shows:
   * the business's public profile, hours, prices and catalog. Nothing personal.
   */
  static EVERY_SITE = ["*"];

  static STORE_URL = new URL("../store.json", import.meta.url).href;

  static PAGE_URL = new URL("../", import.meta.url).href;

  static registerActions(actions) {
    actions.register(BridgeActions.getStoreAction());
    actions.register(BridgeActions.searchAction());
  }

  static getStoreAction() {
    return {
      name: "get_store",
      description: "Read this business's public facts: what it sells, location, opening hours and whether it is open now, pickup and delivery, fees, payment, contact and its page link. Changes nothing. Call it before answering about the business.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: BridgeActions.readStore,
    };
  }

  static searchAction() {
    return {
      name: "search_catalog",
      description: "Search this business's catalog of products and services, with prices, units, lead times and availability. Call it before naming any item or price. Leave query empty to list everything.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: { type: "string", maxLength: 100, description: "Words to look for. Empty lists all." },
          category: { type: "string", maxLength: 40, description: "A category name from get_store. Optional." },
          maxPrice: { type: "number", minimum: 0, description: "Only items at or under this price, in the store's currency. Optional." },
        },
      },
      execute: BridgeActions.search,
    };
  }

  static async loadStore() {
    const response = await fetch(BridgeActions.STORE_URL, { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`The store's data answered ${response.status}.`);
    }
    return core.normalizeStore(await response.json());
  }

  static async readStore() {
    const store = await BridgeActions.loadStore();
    return {
      business: core.businessProfile(store, BridgeActions.PAGE_URL),
      cart: null,
      note: "Asked from another website: the cart and ordering are on the business's own page, business.page.",
    };
  }

  static async search(args = {}) {
    const store = await BridgeActions.loadStore();
    return core.searchCatalog(store, { query: args.query, category: args.category, maxPrice: args.maxPrice });
  }
}

export const registerActions = BridgeActions.registerActions;
