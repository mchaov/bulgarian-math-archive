import { isDeepStrictEqual } from "node:util";
import { participantMaterial, sourceURL } from "../archive/http.mjs";
import { text, day, check as requireThat, root, activeSeries, json } from "../discovery/session.mjs";

// Compare URLs as the scanner does. Browsers can spell the same Bulgarian path
// with either case of percent escapes. Do not fold case-sensitive paths or query values.
export const scoutKey = (series, url) => series + " " + sourceURL(url).replace(/%[a-f0-9]{2}/gi, s => s.toUpperCase());
const host = url => new URL(url).hostname.replace(/^www\./, "");
const decisions = new Set(["monitored", "document", "duplicate", "deferred", "rejected", "needs-approval"]);
const kinds = new Set(["index", "announcement", "paper", "key", "solution", "correction", "other"]);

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
      requireThat(!participantMaterial(decodeURIComponent(url)) && kind !== "other", "Ineligible source " + key);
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
export function candidateDocuments(reviewed, filters, archives) {
  const archived = new Map();
  for (const file of archives) {
    const key = scoutKey(file.series, file.url);
    if (file.date > (archived.get(key) ?? "")) archived.set(key, file.date);
  }
  return [...reviewed.entries()].filter(([key, item]) => item.decision === "document" &&
    (!filters.series || filters.series === item.series) && (!filters.year || filters.year === item.year) &&
    (!filters.round || filters.round === item.round) && (archived.get(key) ?? "") < item.queuedOn
  ).map(([, item]) => item);
}

export function canArchive(run, reviewed, series, url) {
  const key = scoutKey(series, url);
  const pages = run.watchPages?.[series] ?? [];
  if (!pages.some(page => host(page) === host(url))) return false;
  const current = reviewed.get(key);
  const snapshot = run.candidates?.find(doc => scoutKey(doc.series, doc.url) === key);
  // A URL discovered again in HTML cannot bypass its current review or run scope.
  if (snapshot || current) {
    return current?.decision === "document" && isDeepStrictEqual(snapshot, current) &&
      candidateDocuments(reviewed, run.filters, []).includes(current);
  }
  return run.checks.some(c => c.series === series && c.status === "checked" &&
    pages.some(page => scoutKey(series, page) === scoutKey(series, c.url)) &&
    c.links.some(link => scoutKey(series, link.url) === key));
}
