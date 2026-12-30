import { existsSync } from "node:fs";
import { check, safe, json, save } from "../discovery/session.mjs";
import { scoutKey, reviewScouting } from "./scouting.mjs";

const eventKey = e => [e.series, e.year, e.round, e.variant ?? ""].join("/");
const unresolved = new Set(["missing-paper", "missing-key", "ambiguous", "missing-date", "excluded"]);

// Generated outputs contain the current state only. The session itself stays private.
export function stageResearch(base, staged, run, sources) {
  function proposed(path) {
    return json(base, existsSync(safe(base, staged + "/" + path)) ? staged + "/" + path : path);
  }
  const tracking = json(base, "research/tracking.json");
  const events = json(base, "research/events.json");
  const scouting = reviewScouting(proposed("sources/scouting.json"), sources);
  const leads = new Map(tracking.unreviewed.map(e => [scoutKey(e.series, e.url), e]));
  for (const key of scouting.keys()) leads.delete(key);
  for (const c of run.checks) {
    const pages = tracking.checks[c.series] ??= {};
    const prior = pages[c.url];
    check(!prior || prior.date <= c.date, "Newer page check exists for " + c.url);
    const success = c.status === "checked" || c.manualReview;
    pages[c.url] = {
      date: c.date, status: c.status, lastSuccess: success ? c.manualReview?.date ?? c.date : prior?.lastSuccess ?? null,
      ...(c.manualReview && { reviewed: true }), note: c.manualReview?.note ?? c.note,
      sha256: success ? c.sha256 : prior?.sha256,
    };
    for (const link of c.links) {
      const key = scoutKey(c.series, link.url);
      if (!link.known && !scouting.has(key) && !leads.has(key)) {
        leads.set(key, { series: c.series, url: link.url, referrer: c.url, discovered: c.date, kind: link.kind });
      }
    }
  }
  tracking.unreviewed = [...leads.values()];
  for (const note of run.notes) tracking.latest[note.series] = note;
  for (const event of run.events) {
    events.events = events.events.filter(e => eventKey(e) !== eventKey(event));
    if (!["published", "cancelled"].includes(event.status)) events.events.push(event);
  }

  for (const p of run.papers) {
    const { paperId, series, collectionIds, round, period, url, status, reason, next } = p;
    const pending = p.positions.filter(row => unresolved.has(row.status));
    const prior = tracking.queue[paperId];
    check(status === "cancelled" || !prior || prior.pending.every(n => p.numbers?.includes(n)),
      "Review all previously pending positions for " + paperId);
    delete tracking.queue[paperId];
    if (status !== "cancelled") delete tracking.closedAliases[paperId];
    if (p.numbers && !pending.length && status !== "cancelled") continue;
    const queue = status === "cancelled" ? tracking.closedAliases : tracking.queue;
    queue[paperId] = {
      paperId, series, collectionIds, round, period, url, status, reason, next,
      pending: pending.map(row => row.position), positions: pending,
    };
  }
  if (run.archives.length) {
    const originals = new Map(proposed("sources/documents.json").documents.map(d => [d.sha256, d]));
    for (const { series, url, date, sha256 } of run.archives) {
      const doc = originals.get(sha256);
      if (!doc?.series.includes(series) || !doc.urls.some(u => scoutKey(series, u) === scoutKey(series, url))) continue;
      const key = scoutKey(series, url);
      tracking.archived = tracking.archived.filter(e => scoutKey(e.series, e.url) !== key);
      tracking.archived.push({ series, url, date, sha256 });
    }
  }
  save(base, staged + "/research/tracking.json", tracking);
  save(base, staged + "/research/events.json", events);
}
