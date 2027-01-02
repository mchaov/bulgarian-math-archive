import test from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { inspect } from "../../tools/discovery/check.mjs";
import { stageIndexedSources } from "../../tools/discovery/indexed.mjs";
import { root, save, safe, json, workPath } from "../../tools/discovery/session.mjs";
import { archive } from "../../tools/archive/index.mjs";
import { inspectReview } from "../../tools/review/index.mjs";
import { publish } from "../../tools/publication/index.mjs";

const { years } = json(root, "sources/klasirane-resources.json").competitions.find(c => c.code === "EMT");
const first = years[0].rounds[0].groups[0];
const selection = [first.questions, first.keys, years[1].rounds[0].groups[0].questions].map(url => ({
  url, round: "MAIN", evidence: "Approved grade 5 group under the EMT All listing.",
}));
const deps = { log() {}, fetchImpl: () => assert.fail("Index selection must be offline") };
const options = { series: "EMT", indexed: "EMT", year: "2025", round: "MAIN" };
const mock = { execute() {} };

async function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), "archive-registration-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const site = { id: "IS", pages: [{ url: "https://example.org/" }], rounds: ["MAIN"], collectionIds: [5] };
  const existing = { id: "IS", status: "active", collectionIds: [5] };
  save(base, "sources/websites.json", { version: 1, series: [site] });
  save(base, "catalog/competitions.json", { competitions: [existing] });
  save(base, "catalog/collections.json", { collections: [{ id: 5 }] });
  save(base, "sources/scouting.json", { version: 1, entries: [] });
  save(base, "research/tracking.json", { unreviewed: [], archived: [] });
  save(base, "research/events.json", { events: [] });
  const { id } = await inspect(base, { series: "EMT", register: true }, deps);
  const staged = workPath(id) + "/staged/";
  save(base, staged + "sources/websites.json", { version: 1, series: [site, { ...site, id: "EMT", pages: [] }] });
  save(base, staged + "catalog/competitions.json", { competitions: [existing, { ...existing, id: "EMT" }] });
  save(base, staged + "sources/papers/EMT.json", { competitionId: "EMT", papers: [] });
  mkdirSync(safe(base, staged + "research/competitions"), { recursive: true });
  writeFileSync(safe(base, staged + "research/competitions/EMT.md"), "# EMT\n");
  stageIndexedSources(base, id, "EMT", selection);
  return { base, id, staged };
}

test("a registered series can select just its approved indexed documents, without a page request", async t => {
  const { base, id, staged } = await fixture(t);
  writeFileSync(safe(base, staged + "summary.md"), "# Updated summary\n");
  await assert.rejects(inspect(base, options, deps), /inactive/);
  inspectReview(base, id, { ...mock, prepare: true });
  const { digest } = publish(base, id, mock);
  await assert.rejects(inspect(base, options, deps), /inactive/);
  publish(base, id, { ...mock, approval: digest });
  await assert.rejects(inspect(base, { ...options, indexed: "KMS" }, deps), /approved/);
  const run = await inspect(base, options, deps);
  assert.deepEqual(run.candidates.map(c => c.url), [first.questions, first.keys]);
  assert.deepEqual((await inspect(base, { run: run.id }, deps)).candidates, run.candidates);
  await assert.rejects(inspect(base, { run: run.id, indexed: "KMS" }, deps), /scope/);
  const get = url => archive(base, { run: run.id, url }, async () => new Response("%PDF-1.6\n%%EOF"));
  await assert.rejects(get(selection[2].url));
  await assert.rejects(get(first.questions + "#page=2"));
  assert.match((await get(first.questions)).path, /\.pdf$/);
  assert.equal(inspectReview(base, run.id).counts.verified, 0);
  const scouting = json(base, "sources/scouting.json");
  scouting.entries.find(x => x.url === first.questions).decision = "deferred";
  save(base, "sources/scouting.json", scouting);
  await assert.rejects(get(first.questions), /reviewed/);
  assert.throws(() => inspectReview(base, run.id), /Stale/);
});

test("registration protects closed series, other competitions, unlisted links and existing decisions", async t => {
  const { base, id, staged } = await fixture(t);
  await assert.rejects(inspect(base, { series: "EKP", register: true }, deps), /open series/);
  assert.throws(() => stageIndexedSources(base, id, "EMT", [{ ...selection[0], url: first.questions + "2" }]));
  const sites = json(base, staged + "sources/websites.json");
  sites.series[0].pages = [];
  save(base, staged + "sources/websites.json", sites);
  assert.throws(() => inspectReview(base, id), /Unrelated/);
  save(base, staged + "compiled/EMT/2025.json", {});
  assert.throws(() => inspectReview(base, id), /Unexpected registration file/);
});
