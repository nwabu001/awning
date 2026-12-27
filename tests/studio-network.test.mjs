// Drives Awning's own agent network on the built site (dist/studio) with a scripted model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ScriptedModel } from "../src/storefront/tests/scripted_model.mjs";
import { StubDocument } from "../src/storefront/tests/stub_document.mjs";
import { StubOption } from "../src/storefront/tests/stub_option.mjs";

const SITE = new URL("../dist/studio/", import.meta.url);
const BASE = "http://localhost:8080";
const read = (path) => readFileSync(new URL(path, SITE), "utf8");
const load = (path) => import(new URL(path, SITE).href);

globalThis.AWNING_TEST_DIRECTORY = JSON.parse(read("directory.json"));
globalThis.document = StubDocument.fromHtml(read("index.html"), `${BASE}/`);
globalThis.Option = StubOption;

const { ActionRegistry } = await load("runtime/actions.js");
const { AgentNetwork, validateNetwork } = await load("runtime/kernel.js");
const { buildToolTable, dispatchToolCall, runAgent } = await load("runtime/runner.js");
const { TraceBus } = await load("runtime/trace.js");
const { App } = await load("js/app.js");
const { registerActions } = await load("site-actions.js");
const { AssistantMount } = await load("site.js");

const config = JSON.parse(read("awning.network.json"));
const manifest = JSON.parse(read("agent-manifest.json"));
const network = new AgentNetwork(config, "awning");
const registry = new ActionRegistry();
await registerActions({ register: registry.register.bind(registry, { base: BASE, network: "awning" }) });

const context = (confirm, steps = []) => ({
  network, manifest, actions: registry, baseOrigin: BASE, displayOrigin: new URL(BASE).host, trace: new TraceBus(),
  isTop: true, frontMan: network.findFrontMan(), history: [], llm: new ScriptedModel(steps), confirmWebsiteActions: confirm,
});
const tool = async (ctx, agent, name) => (await buildToolTable(ctx, network.getAgentSpec(agent), [], null)).toolByName.get(name);
const yes = async () => true;

test("the network is valid and its partners match the directory", () => {
  assert.deepEqual(validateNetwork(network).errors, []);
  assert.equal(network.findFrontMan(), "awning_guide");
  const front = network.getAgentSpec("awning_guide");
  for (const store of AWNING_TEST_DIRECTORY.stores) {
    assert.ok(front.tools.includes(store.network), store.slug);
    assert.ok(front.instructions.includes(store.tool), store.slug);
    assert.equal(config.link_labels[store.network], store.name);
  }
});

test("the front agent answers from the guide", async () => {
  const ctx = context(yes, [{ tool: "website_get_guide" }, { text: "Awning is free." }]);
  const result = await runAgent(ctx, ctx.frontMan, "What does it cost?", null, []);
  const [receipt] = ctx.llm.toolResults(1);
  assert.equal(receipt.status, "succeeded");
  assert.match(receipt.result.cost, /free/);
  assert.match(result.text, /free/);
});

test("the front agent cannot change the draft itself", async () => {
  const ctx = context(yes);
  assert.equal(await tool(ctx, "awning_guide", "website_add_items"), undefined);
  assert.ok(await tool(ctx, "storefront_builder", "website_add_items"));
});

test("adding items changes the draft, and bad arguments change nothing", async () => {
  const ctx = context(yes);
  const add = await tool(ctx, "storefront_builder", "website_add_items");
  const before = App.page.getDraft();
  const receipt = await dispatchToolCall(ctx, add, { items: [{ name: "Meat pie", price: 1500 }] }, null, []);
  assert.equal(receipt.status, "succeeded");
  const after = App.page.getDraft();
  assert.equal(after.version, before.version + 1);
  assert.equal(after.catalog.at(-1).name, "Meat pie");
  assert.equal(after.catalog.at(-1).price, 1500);
  await assert.rejects(dispatchToolCall(ctx, add, { items: [{ name: "Bad", price: -1 }] }, null, []), /Invalid arguments/);
  assert.deepEqual(App.page.getDraft(), after);
});

test("a download needs confirmation, and a decline changes nothing", async () => {
  assert.equal(await tool(context(undefined), "storefront_builder", "website_download_storefront"), undefined);
  let asked = 0;
  const ctx = context(async () => { asked += 1; return false; });
  const download = await tool(ctx, "storefront_builder", "website_download_storefront");
  const before = App.page.getDraft();
  const receipt = await dispatchToolCall(ctx, download, { expectedVersion: before.version }, null, []);
  assert.equal(asked, 1);
  assert.equal(receipt.status, "cancelled");
  assert.deepEqual(App.page.getDraft(), before);
});

test("a stale download opens no dialog", async () => {
  const ctx = context(AssistantMount.review);
  const download = await tool(ctx, "storefront_builder", "website_download_storefront");
  const dialogs = document.body.children.length;
  const call = dispatchToolCall(ctx, download, { expectedVersion: App.page.getDraft().version - 1 }, null, []);
  const opened = document.body.children.length - dialogs;
  if (opened) document.body.children.at(-1).close();
  assert.equal(opened, 0);
  await assert.rejects(call, /The draft changed/);
});

test("the bridge shares only the directory search, with every site", async () => {
  const bridge = JSON.parse(read("bridge/agent-manifest.json"));
  const shared = [];
  (await load(`bridge/${bridge.actions.module}`)).registerActions({ register: (action) => shared.push(action) });
  assert.deepEqual(shared.map((a) => [a.name, a.effect, a.availability, a.callerOrigins]), [["search_storefronts", "read", "bridge", ["*"]]]);
});
