# Awning

**Every small business, open to agents.**

[Open Awning](https://awning-studio.pages.dev/) · [Sample stores](https://awning-stores.pages.dev/)

![Awning: every small business, open to agents](src/studio/og-image.png)

Millions of kitchens, tailors, farms, salons and repair shops sell through WhatsApp, and AI agents can't see them. Awning gives each one an **open agentic storefront** in minutes: a page customers like, an assistant that fills a cart and prepares a WhatsApp order, and a public agent network that any other agent site can ask. **Main Street** is the directory of those storefronts, and its assistant asks each store's own assistant for you, with your OK.

Built for the Cognizant **Open Agentic Web Challenge**, on the Worldwide Agentic Web MVP spec (Profile 0.3).

## What's inside

| Part | What it is | Network |
| --- | --- | --- |
| **Awning Studio** (`src/studio`) | Build a storefront by hand or by chatting with the assistant, with a live preview, then download it as a complete static site (.zip). | `awning` (`awning_guide` → `storefront_builder`) |
| **Main Street** (`src/studio`) | Search the directory; the assistant can ask any listed store's assistant, after a consent card. | same network, 6 partner storefront networks |
| **Storefront** (`src/storefront`) | The site every business gets: catalog, cart, opening hours, WhatsApp/email orders, an assistant, and a bridge that shares public reads with every site. | `storefront` (`storefront_assistant` → `order_desk`) |
| **Sample stores** (`content/stores`) | Six fictional businesses in Lagos, Accra, Nairobi, Ibadan and Abuja. | one `storefront` network each |

Every site publishes `agent-manifest.json`, a resolved Neuro SAN network (`*.network.json`), the browser runtime and a chat interface. Visitors bring their own model key (Otari by default). Irreversible steps (sending an order, downloading a storefront) always open a confirmation dialog; contacting another site always shows a consent card; other sites can read only a store's public facts, never a visitor's cart.

## Run it

Needs Node 20 or later. No npm packages are needed.

```sh
npm run build          # builds dist/studio and dist/stores
npm run check          # builds, then validates every network
npm test               # builds, then runs all 37 tests, three suites at once
npm run serve:studio   # http://127.0.0.1:8080
npm run serve:stores   # http://localhost:8081   (in a second terminal)
```

Open the studio at `http://127.0.0.1:8080/` and the stores at `http://localhost:8081/`. The two host names keep the sites on separate origins, as they are in production.

For production, set `AWNING_ORIGIN`, `STORES_ORIGIN` and `REPO_URL` (see `.env.example`) before `npm run build`, then publish `dist/studio` and `dist/stores` as two sites. `_headers` files give Netlify and Cloudflare Pages the CORS and sandbox headers the spec needs.

## Conformance

The official checker (`conformance/check_site.mjs` in cognizant-ai-labs/agentic-web) passes on the studio, all six stores and a storefront exported from the studio. The scripted page checks confirm that the page runs its network, calls site actions, asks before irreversible actions, asks before contacting a partner, and sends the key only to the model router.

## Layout

```
src/studio       Awning: Studio, Main Street, guide (index.html, js/, awning.hocon, site-actions.js)
src/storefront   The storefront every business gets (storefront.hocon, site-actions.js, bridge/, tests/)
tests            Studio unit tests and agent network tests
src/shared       Logo, fonts, base styles
content/stores   Sample store data (store.json format, schema awning.store/v1)
tools            build.mjs, serve.mjs (honours _headers), test.mjs
vendor           The official agentify-website runtime and build scripts (Apache-2.0)
```

## License

Apache-2.0. See `LICENSE` and `NOTICE`.
