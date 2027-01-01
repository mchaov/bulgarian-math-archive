import { isDeepStrictEqual } from "node:util";
import { excludedSource, participantMaterial, sourceURL } from "../archive/http.mjs";
import { klasiraneEntry, klasiraneScope } from "../archive/klasirane.mjs";
import { text, day, check as requireThat, root, activeSeries, json } from "../discovery/session.mjs";

// Compare URLs as the scanner does. Browsers can spell the same Bulgarian path
// with either case of percent escapes. Do not fold case-sensitive paths or query values.
export const scoutKey = (series, url) => series + " " + sourceURL(url).replace(/%[a-f0-9]{2}/gi, s => s.toUpperCase());
const host = url => new URL(url).hostname.replace(/^www\./, "");
const decisions = new Set(["monitored", "document", "duplicate", "deferred", "rejected", "needs-approval"]);
const kinds = new Set(["index", "announcement", "paper", "key", "solution", "correction", "other"]);

// Two pairs of separate listings share an archive series. Approval of the
// international final does not include that team's Bulgarian selection tests.
const olympiads = {
  BMO: ["BMO", "FINAL"], KBOM: ["BMO", "SELECTION"],
  IMO: ["IMO", "FINAL"], KMOM: ["IMO", "SELECTION"],
};

function matchesListing(entry, listed, source) {
  const { series, round, year, decision, kind, url, referrer, label } = entry;
  const [competition, stage] = olympiads[listed.code] ?? [];
  if (participantMaterial(label ?? "") || (competition && competition !== series)) return false;
  if (decision === "monitored") return !listed.role && kind === "index";
  return listed.year === year && (!stage || stage === round) && klasiraneScope(url, [referrer]) &&
    klasiraneScope(url, source.pages.map(p => p.url)) &&
    (listed.role === "questions" ? kind === "paper" : listed.role === "keys" && ["key", "solution"].includes(kind));
}

export function reviewScouting(log = json(root, "sources/scouting.json"), sources = activeSeries(root)) {
  requireThat(log.version === 1 && Array.isArray(log.entries), "Invalid scouting log");
  const reviewed = new Map();
  for (const entry of log.entries) {
    const {series, url, referrer, discovered, inspected, kind, decision, evidence, next, year, round, queuedOn} = entry;
    const source = sources.find(s => s.id === series);
    const key = scoutKey(series, url);
    requireThat(source && decisions.has(decision) && kinds.has(kind) && !reviewed.has(key) &&
      day(discovered) && day(inspected) && inspected >= discovered && text(evidence) && text(next) &&
      text(referrer) && sourceURL(referrer) && (year === undefined || Number.isInteger(year)) &&
      (round === undefined || (text(round) && source.rounds.includes(round))),
    "Invalid or duplicate scouting evidence " + key);
    if (decision === "monitored" || decision === "document") {
      requireThat(!excludedSource(url) && kind !== "other", "Ineligible source " + key);
      const listed = klasiraneEntry(url);
      if (listed) requireThat(matchesListing(entry, listed, source), "Mismatched indexed source " + key);
      if (decision === "monitored") {
        requireThat(source.pages.some(p => scoutKey(series,p.url) === key), "Missing monitored page " + key);
      } else {
        requireThat(source.pages.some(p => host(p.url) === host(url)) && kind !== "index" &&
          Number.isInteger(year) && year >= 1900 && year <= 9999 && text(round) &&
          day(queuedOn) && queuedOn >= discovered && queuedOn <= inspected,
        "Document needs a monitored host, year, round and queue date " + key);
      }
    }
    reviewed.set(key, entry);
  }
  return reviewed;
}

// A document is a lead, never an automated page check. An explicit reinspection
// after archival can queue a new revision at the same address.
function inScope(item, filters) {
  return item.decision === "document" && (!filters.series || filters.series === item.series) &&
    (!filters.year || filters.year === item.year) && (!filters.round || filters.round === item.round);
}

export function candidateDocuments(reviewed, filters, archives) {
  const archived = new Map();
  for (const file of archives) {
    const key = scoutKey(file.series, file.url);
    if (file.date > (archived.get(key) ?? "")) archived.set(key, file.date);
  }
  return [...reviewed.entries()].filter(([key, item]) => inScope(item, filters) && (archived.get(key) ?? "") < item.queuedOn
  ).map(([, item]) => item);
}

export function canArchive(run, reviewed, series, url) {
  const key = scoutKey(series, url);
  const pages = run.watchPages?.[series] ?? [];
  if (!pages.some(page => host(page) === host(url))) return false;
  const current = reviewed.get(key);
  if (excludedSource(url)) return false;
  if (klasiraneEntry(url)) {
    return !!current && current.url === url && inScope(current, run.filters) && klasiraneScope(url, pages) &&
      !!run.candidates?.some(doc => doc.series === series && doc.url === url && isDeepStrictEqual(doc, current));
  }
  const snapshot = run.candidates?.find(doc => scoutKey(doc.series, doc.url) === key);
  // A URL discovered again in HTML cannot bypass its current review or run scope.
  if (snapshot || current) {
    return !!current && inScope(current, run.filters) && isDeepStrictEqual(snapshot, current);
  }
  return run.checks.some(c => c.series === series && c.status === "checked" &&
    pages.some(page => scoutKey(series, page) === scoutKey(series, c.url)) &&
    c.links.some(link => scoutKey(series, link.url) === key));
}
