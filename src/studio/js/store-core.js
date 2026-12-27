// In the source tree this re-exports the storefront's logic, so there is one copy.
// tools/build.mjs replaces this file in dist/ with src/storefront/store-core.js itself.
export * from "../../storefront/store-core.js";
