// Unit tests for the Studio's pure modules and the sample stores.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import * as core from "../src/storefront/store-core.js";
import { monogramIcon, patchManifest, patchPage } from "../src/studio/js/exporter.js";
import { directoryEntry, searchDirectory } from "../src/studio/js/main-street.js";
import { Draft, expandDays, STARTERS } from "../src/studio/js/studio-core.js";
import { crc32, makeZip } from "../src/studio/js/zip.js";

const STORES = new URL("../content/stores/", import.meta.url);
const records = readdirSync(STORES).filter((n) => n.endsWith(".json")).map((n) => JSON.parse(readFileSync(new URL(n, STORES), "utf8")));
const entries = records.map((r) => directoryEntry(r, `https://stores.example/${r.slug}/`));
const slugs = (options) => searchDirectory(entries, options).stores.map((s) => s.slug);

test("each accepted draft change raises the version by one", () => {
  const draft = new Draft(STARTERS.blank);
  const changes = [
    () => draft.updateBusiness({ name: "Ikeja Bakes", currency: "ngn" }),
    () => draft.setContact({ whatsapp: "+234 803 123 4567" }),
    () => draft.setHours({ days: ["weekdays", "sat"], open: "08:00", close: "18:00" }),
    () => draft.setFulfilment({ delivery: true, deliveryFee: 1000 }),
    () => draft.addItems([{ name: "Meat pie", price: 1500 }]),
  ];
  for (const change of changes) {
    const before = draft.version;
    const result = change();
    assert.equal(result.ok, true, result.reason);
    assert.equal(draft.version, before + 1);
  }
  const { catalog, contact, business, hours } = draft.summary();
  assert.equal(contact.whatsapp, "2348031234567");
  assert.equal(business.currency, "NGN");
  assert.deepEqual(hours.find((d) => d.day === "sat"), { day: "sat", open: "08:00", close: "18:00" });
  assert.equal(hours.find((d) => d.day === "sun").open, null);
  const [item] = catalog;
  assert.equal(draft.updateItem(item.id, { price: 1800 }).ok, true);
  assert.equal(draft.summary().catalog[0].price, 1800);
  assert.equal(draft.removeItem(item.id).ok, true);
  assert.equal(draft.summary().catalog.length, 0);
});

test("the assistant never mixes the first visit's sample items into an owner's store", () => {
  const first = new Draft();
  assert.equal(first.summary().catalog.length, 2, "a first visit shows the sample menu");
  const owner = first.ownerDraft;
  assert.equal(owner.version, first.version);
  assert.equal(owner.addItems([{ name: "Meat pie", price: 1500 }]).ok, true);
  assert.deepEqual(owner.summary().catalog.map((i) => i.name), ["Meat pie"]);
  assert.equal(owner.summary().fulfilment.delivery, false);
  assert.equal(owner.ownerDraft, owner);
  // What the owner typed by hand, or a starting point they chose, is theirs to keep.
  const typed = new Draft();
  typed.updateBusiness({ name: "Titi" });
  assert.equal(typed.ownerDraft, typed);
  const chosen = new Draft(STARTERS.fashion);
  assert.equal(chosen.ownerDraft, chosen);
});

test("bad draft input is refused with a reason and changes nothing", () => {
  const draft = new Draft(STARTERS.food);
  const before = JSON.stringify(draft.summary());
  const refused = [
    draft.setContact({ whatsapp: "0803 123 4567" }),
    draft.setContact({ email: "not-an-email" }),
    draft.setHours({ days: ["mon"], open: "18:00", close: "08:00" }),
    draft.setHours({ days: ["mon"], open: "8am", close: "18:00" }),
    draft.setHours({ days: ["someday"], closed: true }),
    draft.setFulfilment({ deliveryFee: -1 }),
    draft.setFulfilment({ pickup: false, delivery: false }),
    draft.addItems([{ name: "Free money", price: -5 }]),
    draft.addItems([{ price: 5 }]),
    draft.updateItem("no-such-item", { price: 1 }),
    draft.updateItem(draft.store.catalog[0].id, { price: -1 }),
    draft.removeItem("no-such-item"),
    draft.updateBusiness({ currency: "naira" }),
    draft.updateBusiness({ timezone: "Lagos" }),
    draft.updateBusiness({ accent: "teal" }),
  ];
  for (const result of refused) {
    assert.equal(result.ok, false);
    assert.ok(result.reason.length > 10);
  }
  assert.equal(JSON.stringify(draft.summary()), before);
});

test("a new draft shows naira prices with the naira sign", () => {
  assert.match(new Draft(STARTERS.food).summary().catalog[0].priceText, /^₦4,500/);
});

test("day groups expand in week order", () => {
  assert.deepEqual(expandDays(["sat", "weekdays"]), ["mon", "tue", "wed", "thu", "fri", "sat"]);
  assert.equal(expandDays("every day").length, 7);
});

test("Main Street searches by words, category and country", () => {
  assert.equal(slugs({ query: "jollof" })[0], "mama-titi-kitchen");
  assert.ok(slugs({ query: "puncture" }).includes("kofi-cycles"));
  assert.deepEqual(slugs({ query: "zzzznothing" }), []);
  assert.equal(slugs({}).length, records.length);
  const kofi = entries.find((e) => e.slug === "kofi-cycles");
  assert.ok(slugs({ category: kofi.category.toUpperCase() }).includes("kofi-cycles"));
  assert.deepEqual(slugs({ country: kofi.country }), entries.filter((e) => e.country === kofi.country).map((e) => e.slug));
});

test("open now follows each store's own clock", () => {
  const night = new Date("2027-01-06T02:00:00Z");
  assert.deepEqual(searchDirectory(entries, { openNow: true, now: night }).stores, []);
  const noon = new Date("2027-01-06T12:00:00Z"); // Wednesday, 13:00 in Lagos
  const open = searchDirectory(entries, { openNow: true, now: noon }).stores;
  assert.ok(open.length > 0);
  assert.ok(open.every((s) => s.openNow));
});

test("a directory entry names the partner tool from the network path", () => {
  const kofi = entries.find((e) => e.slug === "kofi-cycles");
  assert.equal(kofi.tool, "kofi_cycles_storefront");
  assert.equal(kofi.network, "https://stores.example/kofi-cycles/storefront");
});

test("the zip opens in an independent reader with its contents intact", (t) => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const folder = mkdtempSync(join(tmpdir(), "awning-zip-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, "store.zip");
  writeFileSync(file, makeZip([{ name: "shop/store.json", data: "{}\n" }, { name: "shop/naïve.txt", data: new Uint8Array([0, 255, 7]) }]));
  // Python's zipfile checks every CRC, and is on Windows, macOS and Linux runners.
  const script = "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(ascii(z.namelist()), list(z.read(z.namelist()[1])))";
  let output;
  for (const python of ["python3", "python"]) {
    try {
      output = execFileSync(python, ["-c", script, file], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      break;
    } catch {
      // Try the next name.
    }
  }
  if (!output) return t.skip("Python was not found, so the archive was not opened.");
  assert.equal(output.trim(), "['shop/store.json', 'shop/na\\xefve.txt'] [0, 255, 7]");
});

test("the export names the manifest, page and icon after the business, escaped", () => {
  const record = { name: 'Ada & <Sons>', tagline: 'The "best"', about: "", theme: { accent: "#B4491A" } };
  const source = { brand: "x", networks: [{ name: "storefront", description: "x" }], theme: { primary: "#000000", radius: 4 } };
  const manifest = patchManifest(source, record);
  assert.equal(manifest.brand, "Ada & <Sons> Assistant");
  assert.equal(manifest.networks[0].name, "storefront");
  assert.deepEqual(manifest.theme, { primary: "#B4491A", radius: 4 });
  assert.equal(source.brand, "x");
  const page = patchPage('<title>Old</title><meta name="description" content="old">', record);
  assert.ok(page.includes("<title>Ada &amp; &lt;Sons&gt; · The &quot;best&quot;</title>"));
  assert.ok(!page.includes("old"));
  assert.match(monogramIcon(record), /#B4491A[\s\S]*>AS<\/text>/);
  assert.match(monogramIcon({ name: "", theme: { accent: '"/><script>' } }), /#0F5C55/);
});

test("every sample store is complete and marked as a sample", () => {
  assert.equal(records.length, 6);
  for (const record of records) {
    const store = core.normalizeStore(record);
    assert.equal(record.demo, true, record.slug);
    assert.equal(store.slug, record.slug);
    assert.deepEqual(core.readiness(store).missing, [], record.slug);
  }
});
