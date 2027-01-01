import { mkdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { activeSeries, check, json, main, root, safe, session, today, workPath } from "./session.mjs";
import { discover } from "./pages.mjs";
import { candidateDocuments, reviewScouting, scoutKey } from "../review/scouting.mjs";
import { klasiraneEntry } from "../archive/klasirane.mjs";

function reserve(base) {
  const start = today();
  mkdirSync(safe(base, ".work"), { recursive: true });
  for (let n = 1; ; n++) {
    const id = start + "-" + String(n).padStart(2, "0");
    try {
      mkdirSync(safe(base, workPath(id)));
      return id;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
}

export async function inspect(base, options, { fetchImpl = fetch, log = console.log } = {}) {
  const { run: resume, series, year, round, indexed, register } = options;
  check(year === undefined || /^\d{4}$/.test(year), "Expected an event year");
  const filters = { series: series?.toUpperCase(), year: year ? Number(year) : undefined, round: round?.toUpperCase(), indexed };
  if (register) {
    check(!resume && !indexed && !round && !year && /^[A-Z]+$/.test(filters.series ?? "") &&
      filters.series !== "EKP", "Register just one open series in a fresh session");
    const id = reserve(base);
    const run = { id, started: today(), filters, registration: true, checks: [], archives: [],
      events: [], papers: [], notes: [], watchPages: {}, candidates: [] };
    session(base, id).persist(run);
    log("Stage registration in", workPath(id) + "/staged");
    return run;
  }
  const existing = resume && session(base, resume);
  if (existing) {
    existing.editable();
    check(existing.findings && !existing.findings.registration && Object.entries(filters).every(([k, v]) => v === undefined ||
      v === existing.findings.filters[k]), "Resume an existing run with its original scope");
  }
  const scope = existing ? existing.findings.filters : filters;
  const sources = activeSeries(base);
  const selected = sources.filter(s => (!scope.series || scope.series === s.id) &&
    (!scope.round || s.rounds.includes(scope.round)));
  check(selected.length, "Unknown or inactive series or round");
  const reviewed = reviewScouting(json(base, "sources/scouting.json"), sources);
  const tracking = json(base, "research/tracking.json");
  let candidates = candidateDocuments(reviewed, scope, tracking.archived);
  if (scope.indexed !== undefined) {
    check(scope.series && scope.indexed && selected[0].pages.some(p => klasiraneEntry(p.url)?.code === scope.indexed),
      "Choose one series with an approved Klasirane page for this code");
    candidates = candidates.filter(doc => klasiraneEntry(doc.url)?.code === scope.indexed);
  }
  const current = existing || session(base, reserve(base));
  const run = current.findings ?? {
    id: current.path.split("/").at(-1), started: today(), filters,
    checks: [], archives: [], events: [], papers: [], notes: [],
    watchPages: Object.fromEntries(selected.map(s => [s.id, s.pages.map(p => p.url)])),
    candidates,
  };
  if (existing) {
    for (const item of selected) {
      const initial = new Set(run.watchPages[item.id]?.map(url => scoutKey(item.id, url)));
      check(initial.size === item.pages.length && item.pages.every(p => initial.has(scoutKey(item.id, p.url))),
        "Watch list changed. Start a fresh session.");
    }
  } else current.persist(run);
  for (const doc of run.candidates) log(run.id, doc.series, "document", doc.kind, doc.url);
  if (scope.indexed) {
    log("Review", current.path + "/findings.json");
    return run;
  }
  const documents = json(base, "sources/documents.json").documents;
  for (const item of selected) {
    const known = new Set([
      ...[...reviewed.values(), ...tracking.unreviewed].filter(x => x.series === item.id).map(x => x.url),
      ...documents.filter(d => d.series.includes(item.id)).flatMap(d => d.urls),
    ]);
    for (const page of item.pages) {
      const index = run.checks.findIndex(c => scoutKey(c.series, c.url) === scoutKey(item.id, page.url));
      const last = run.checks[index];
      if (last && (last.status === "checked" || last.manualReview)) continue;
      const [result] = await discover({ ...item, pages: [page] }, { ...scope, fetchImpl, known });
      const entry = { series: item.id, date: today(), ...result };
      const prior = tracking.checks[item.id]?.[page.url]?.sha256;
      if (prior && result.sha256) entry.changed = prior !== result.sha256;
      if (last) run.checks[index] = entry;
      else run.checks.push(entry);
      current.persist(run);
      log(run.id, item.id, entry.status, entry.links.filter(link => !link.known).length, page.url);
    }
  }
  log("Review", current.path + "/findings.json");
  return run;
}

if (main(import.meta.url)) {
  const { values } = parseArgs({ options: { register: { type: "boolean" }, ...Object.fromEntries(
    ["run", "series", "year", "round", "indexed"].map(key => [key, { type: "string" }])
  ) } });
  await inspect(root, values);
}
