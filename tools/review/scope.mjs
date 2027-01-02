import { existsSync } from "node:fs";
import { isDeepStrictEqual as same } from "node:util";
import { check, activeSeries, json, safe } from "../discovery/session.mjs";
import { klasiraneEntry } from "../archive/klasirane.mjs";
import { list } from "../publication/files.mjs";
import { reviewScouting, canArchive } from "./scouting.mjs";

// A registration can introduce a series and monitored sources, never an edition.
// Check the *proposed* watch list only here. Downloads still use the live list.
function registration(base, staged, run) {
  const id = run.filters.series;
  check(/^[A-Z]+$/.test(id ?? "") && id !== "EKP" && !run.filters.indexed &&
    ["checks", "archives", "comparisons", "events", "papers", "notes", "candidates"].every(k => !run[k]?.length),
  "Expected a metadata-only registration");
  const proposed = path => existsSync(safe(base, staged + "/" + path)) ? staged + "/" + path : path;
  const register = "sources/papers/" + id + ".json";
  const allowed = new Set(["catalog/competitions.json", "catalog/collections.json", "sources/websites.json",
    "sources/scouting.json", register, "research/competitions/" + id + ".md", "research/tracking.json",
    "research/events.json", "research/OVERVIEW.md", "research/OUTSTANDING.md", "research/COVERAGE.md",
    "research/LEDGER.md", "research/MISSING.md", "research/MISSING.html", "summary.md"]);
  for (const path of list(base, staged)) check(allowed.has(path), "Unexpected registration file " + path);

  function additions(path, key, accepts) {
    const before = json(base, path)[key], after = json(base, proposed(path))[key];
    const other = rows => rows.filter(x => !accepts(x));
    check(same(other(before), other(after)), "Unrelated registration change in " + path);
    return after;
  }
  const matches = x => x.id === id;
  const catalog = "catalog/competitions.json";
  const prior = json(base, catalog).competitions.find(matches);
  const item = additions(catalog, "competitions", matches).find(matches);
  check(item?.status === "active" && (!prior || same(prior, item)), "Expected a new or unchanged active competition");
  const collections = "catalog/collections.json";
  const known = new Set(json(base, collections).collections.map(c => c.id));
  additions(collections, "collections", c => !known.has(c.id) && item.collectionIds.includes(c.id));
  if (!prior) {
    const empty = json(base, proposed(register));
    check(empty.competitionId === id && !empty.papers.length &&
      existsSync(safe(base, staged + "/research/competitions/" + id + ".md")), "Add an empty register and brief");
  } else check(proposed(register) === register, "Keep existing paper registers unchanged");
  const sites = additions("sources/websites.json", "series", matches);
  const previous = activeSeries(base).find(matches);
  const site = sites.find(matches);
  check(site?.pages.length && (!previous || same(previous, {
    ...site, pages: site.pages.slice(0, previous.pages.length),
  })), "Preserve the previous watch list");
  const rows = additions("sources/scouting.json", "entries", e => e.series === id);
  const priorRows = json(base, "sources/scouting.json").entries.filter(e => e.series === id);
  check(same(priorRows, rows.filter(e => e.series === id).slice(0, priorRows.length)), "Preserve previous source decisions");
  reviewScouting({ version: 1, entries: rows }, sites);
  return sites;
}

export function reviewScope(base, staged, run) {
  if (run.registration) return registration(base, staged, run);
  const sources = activeSeries(base);
  if (run.filters.indexed !== undefined) {
    const { series, indexed } = run.filters;
    const site = sources.find(s => s.id === series);
    const reviewed = reviewScouting(json(base, "sources/scouting.json"), sources);
    check(indexed && site?.pages.some(p => klasiraneEntry(p.url)?.code === indexed) && !run.checks.length,
      "Missing indexed source");
    const urls = new Set(run.candidates.map(c => c.url));
    for (const d of [...run.candidates, ...run.archives, ...(run.comparisons ?? [])]) {
      check(d.series === series && klasiraneEntry(d.url)?.code === indexed && urls.has(d.url) &&
        canArchive(run, reviewed, series, d.url), "Stale or unrelated indexed document " + d.url);
    }
  }
  return sources;
}
