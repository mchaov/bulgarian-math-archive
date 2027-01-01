import { klasiraneEntry } from "../archive/klasirane.mjs";
import { reviewScouting, scoutKey } from "../review/scouting.mjs";
import { check, fileHash, json, session, save, text, today } from "./session.mjs";

// Called once on a staged registration, after checking the exact source groups.
// An empty cell, a video or a guessed URL cannot create a document decision.
export function stageIndexedSources(base, id, code, selections) {
  const current = session(base, id);
  current.editable();
  check(current.findings?.registration && selections.length, "Choose a registration and reviewed documents");
  const series = current.findings.filters.series;
  const path = current.path + "/staged/";
  const sites = json(base, path + "sources/websites.json");
  const site = sites.series.find(s => s.id === series);
  check(site, "Stage the new or existing watch list first");
  check(!fileHash(base, path + "sources/scouting.json"), "A staged scouting log already exists");
  const log = json(base, "sources/scouting.json");
  const known = new Set(log.entries.map(e => scoutKey(e.series, e.url)));
  const inspected = today();
  function add(row) {
    const key = scoutKey(series, row.url);
    check(!known.has(key), "Preserve the previous decision " + key);
    known.add(key);
    log.entries.push({ series, discovered: "2026-12-31", inspected, ...row });
  }
  for (const { url, round, evidence } of selections) {
    const item = klasiraneEntry(url);
    check(item?.role && item.code === code && text(evidence), "Expected documented links for a single source code");
    const { roundPage, page, year, role } = item;
    if (!site.pages.some(p => p.url === roundPage)) {
      site.pages.push({ label: site.name + " · " + item.round, url: roundPage });
    }
    if (!known.has(scoutKey(series, roundPage))) {
      add({ url: roundPage, referrer: page, kind: "index", decision: "monitored",
        evidence: "Approved Klasirane index for " + code + " / " + item.round + ".",
        next: "Compare future snapshots with the reviewed documents." });
    }
    add({ url, referrer: roundPage, year, round, queuedOn: inspected,
      kind: role === "questions" ? "paper" : "key", decision: "document", evidence,
      next: "Check the printed edition, group and content against the register." });
  }
  reviewScouting(log, sites.series);
  save(base, path + "sources/websites.json", sites);
  save(base, path + "sources/scouting.json", log);
}
