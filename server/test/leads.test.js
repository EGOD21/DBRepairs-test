import test from "node:test";
import assert from "node:assert/strict";
import { industryOf, leadInput, parseCsv, planImport, townOf } from "../src/leads.js";

test("categories fall into the right group and towns come out of addresses", () => {
  const groups = { restaurant: "food", "place of worship": "church", "car repair": "auto", car: "auto", "carpet": "trades", "bail bond agent": "professional", hvac: "trades",
    "second hand": "retail", cannabis: "health", motel: "lodging", "educational institution": "school", "doityourself": "retail", "": "other", caterer: "food", religion: "church" };
  for (const [kind, group] of Object.entries(groups)) assert.equal(industryOf(kind), group, kind);
  assert.equal(townOf("12 Main St, West Plains"), "West Plains");
  assert.equal(townOf("12 Main St, Springfield, MO 65801"), "Springfield");
  assert.equal(townOf("12 Main St, Suite 4"), null);
  assert.equal(townOf("12 Main St"), null);
});

test("CSV keeps quoted commas, quotes and line breaks", () => {
  assert.deepEqual(parseCsv('\uFEFFName,Note\r\n"A ""B"", C","two\nlines"\r\n\r\nD,\r\n'), [{ name: 'A "B", C', note: "two\nlines" }, { name: "D", note: "" }]);
  assert.throws(() => parseCsv('name\n"open'));
  assert.throws(() => parseCsv(""));
});

test("a lead's fields are checked, and a closed or stopped lead has no follow-up", () => {
  const lead = leadInput({ name: "Bolt", category: "car repair", address: "1 A St, Joplin", website: "bolt.example", follow_up_on: "2027-01-05" });
  assert.deepEqual([lead.industry, lead.town, lead.website, lead.follow_up_on], ["auto", "Joplin", "https://bolt.example/", "2027-01-05"]);
  assert.equal(leadInput({ phone: "1" }, lead).town, "Joplin");
  assert.equal(leadInput({ address: "2 B St, Neosho" }, lead).town, "Neosho");
  assert.equal(leadInput({ industry: "retail" }, lead).industry, "retail");
  assert.equal(leadInput({ category: "cafe" }, lead).industry, "food");
  for (const change of [{ do_not_contact: true }, { stage: "lost" }]) assert.equal(leadInput(change, lead).follow_up_on, null);
  for (const bad of [{}, { name: "" }, { name: "A", id: 1 }, { name: "A", email: "nope" }, { name: "A", website: "javascript:alert(1)" }, { name: "A", stage: "x" }]) assert.throws(() => leadInput(bad));
});

test("importing leaves out leads and customers already there, but keeps same-named places in other towns", () => {
  const known = { leads: [{ name: "Grace Church", phone: "417-555-0100", town: "Joplin" }], customers: [{ phone: "(417) 555-0111", email: "Pat@Example.com" }] };
  const { add, skipped } = planImport([
    { name: "GRACE church", phone: "+1 417 555 0100" }, { name: "Grace Church", phone: "417-555-0199", city: "Branson" }, { name: "Shop", phone: "4175550111" },
    { name: "Pat", email: "pat@example.com" }, { name: "" }, { name: "Twin", phone: "417-555-0177", map: "m/9" }, { name: "Renamed", map: "m/9" }, { name: "Office", phone: "417-555-0177" },
  ], known);
  assert.deepEqual(add.map((l) => l.name), ["Grace Church", "Twin", "Office"]);
  assert.match(add[2].notes, /Shares its phone/);
  assert.deepEqual(skipped.map((s) => [s.row, s.reason]), [[1, "Already a lead"], [3, "Already a customer"], [4, "Already a customer"], [5, "name is required"], [7, "Already a lead"]]);
});
