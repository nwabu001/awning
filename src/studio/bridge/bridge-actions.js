// The read Awning shares with other agent sites, through its action bridge: a search of
// Main Street. It runs in a hidden frame on Awning's origin with Awning's own code and
// directory.json. Nothing here sees the page or anyone's draft.
import { searchDirectory } from "../js/main-street.js";

class BridgeActions {
  /** Every site on the web: the directory is public. */
  static EVERY_SITE = ["*"];

  static DIRECTORY_URL = new URL("../directory.json", import.meta.url).href;

  static registerActions(actions) {
    actions.register({
      name: "search_storefronts",
      description: "Search Main Street, Awning's directory of open agentic storefronts, by words, category, country and open now. Returns each store's name, location, open status, highlights, page and network. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: { type: "string", maxLength: 100, description: "Words to look for. Empty lists all." },
          category: { type: "string", maxLength: 60, description: "Exact category name. Optional." },
          country: { type: "string", maxLength: 60, description: "Country name. Optional." },
          openNow: { type: "boolean", description: "Only stores open now." },
        },
      },
      execute: BridgeActions.search,
    });
  }

  static async search(args = {}) {
    const response = await fetch(BridgeActions.DIRECTORY_URL, { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`Main Street answered ${response.status}.`);
    }
    const directory = await response.json();
    return searchDirectory(directory.stores || [], args);
  }
}

export const registerActions = BridgeActions.registerActions;
