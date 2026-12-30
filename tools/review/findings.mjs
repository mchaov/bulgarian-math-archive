import { sourceURL } from "../archive/http.mjs";
import { activeSeries, check as requireThat, day, root, text, workPath } from "../discovery/session.mjs";
import { reviewScouting, candidateDocuments } from "./scouting.mjs";

const blocked = new Set(["missing-paper", "missing-key", "ambiguous", "missing-date", "excluded"]);
const phases = new Set(["announced", "awaiting-publication", "located", "archived", "in-review",
  "reviewed", "published", "inaccessible", "incomplete", "postponed", "cancelled"]);

const link = value => text(value) && Boolean(sourceURL(value));
export const positionKey = ({ paperId, position }) => paperId + " № " + position;

// A source check can finish without a paper. An unnumbered paper has no inferred positions.
export function review(run, sources = activeSeries(root)) {
  workPath(run.id);
  requireThat(day(run.started), "Invalid run date");
  const series = id => sources.some(s => s.id === id) && (!run.filters.series || run.filters.series === id);
  for (const list of ["checks", "archives", "events", "papers", "notes"]) {
    requireThat(Array.isArray(run[list]), "Missing " + list);
  }
  if (run.candidates !== undefined) {
    const entries = reviewScouting({version:1, entries:run.candidates}, sources);
    requireThat(candidateDocuments(entries, run.filters, []).length === entries.size, "Out-of-scope document");
  }
  for (const check of run.checks) {
    if (check.manualReview !== undefined) {
      requireThat(check.status === "manual" && day(check.manualReview?.date) &&
        check.manualReview.date >= check.date && text(check.manualReview.note), "Invalid manual review");
    }
    requireThat(series(check.series) && day(check.date) && link(check.url) &&
      ["checked", "failed", "manual"].includes(check.status) && Array.isArray(check.links) &&
      check.links.every(x => link(x.url) && typeof x.known === "boolean"), "Invalid source check");
  }
  for (const file of [...run.archives, ...(run.comparisons ?? [])]) {
    requireThat(series(file.series) && link(file.url) && text(file.path) && /^[a-f0-9]{64}$/.test(file.sha256),
      "Missing document evidence");
  }
  for (const entry of [...run.notes, ...run.events]) {
    requireThat(series(entry.series) && link(entry.url) && text(entry.note) && day(entry.nextCheck), "Incomplete follow-up");
  }
  for (const event of run.events) {
    requireThat(Number.isInteger(event.year) && text(event.round) && text(event.period) && phases.has(event.status) &&
      (event.expectedPapers === null || (Number.isInteger(event.expectedPapers) && event.expectedPapers > 0)), "Invalid announcement");
  }
  const papers = new Set();
  const ready = new Map();
  let pending = 0, gaps = 0, unknown = 0, published = 0;
  for (const p of run.papers) {
    const {paperId, collectionIds, numbers, positions} = p;
    const source = sources.find(s => s.id === p.series);
    requireThat(series(p.series) && paperId?.startsWith(p.series + "-") && /^[A-Z]+-\d{4}-[A-Za-z0-9-]+$/.test(paperId) &&
      !papers.has(paperId), "Invalid or duplicate paper " + paperId);
    papers.add(paperId);
    requireThat(phases.has(p.status) && text(p.round) && source.rounds.includes(p.round) &&
      Array.isArray(collectionIds) && collectionIds.length && new Set(collectionIds).size === collectionIds.length &&
      collectionIds.every(id => source.collectionIds.includes(id)) &&
      (!run.filters.year || paperId.split("-")[1] === String(run.filters.year)) &&
      (!run.filters.round || run.filters.round === p.round) &&
      link(p.url) && Array.isArray(positions), "Missing paper evidence " + paperId);
    if (numbers === null) {
      requireThat(!positions.length && text(p.reason) && text(p.next) && !["reviewed", "published"].includes(p.status),
        "Unnumbered paper requires a reason and follow-up " + paperId);
      unknown++;
      continue;
    }
    requireThat(Array.isArray(numbers) && numbers.length && numbers.length === positions.length &&
      numbers.every(text) && new Set(numbers).size === numbers.length, "Incomplete numbering " + paperId);
    positions.forEach((row, i) => {
      const ref = positionKey({paperId, position:row.position});
      requireThat(row.position === numbers[i], "Out-of-order position " + ref);
      if (row.status === "pending" || blocked.has(row.status)) {
        requireThat(text(row.reason) && text(row.next), "Missing reason or next action " + ref);
        if (row.status === "pending") {
          requireThat(!["reviewed", "published"].includes(p.status), "Unfinished review " + ref);
          pending++;
        } else gaps++;
        return;
      }
      if (row.status === "published" || row.status === "duplicate") {
        requireThat(text(row.id), "Missing unchanged ID " + ref);
        published++;
        return;
      }
      requireThat(row.status === "verified" &&
        ["add","repeat","correct"].includes(row.action) && text(row.id) && text(p.period) &&
        text(row.question) && link(row.questionUrl) && text(row.duplicateCheck) && row.visuallyChecked === true,
      "Missing prompt, source or duplicate review " + ref);
      const pair = row.answerBasis + "/" + row.solutionBasis;
      requireThat(["official-key/official-solution","official-key/best-effort","official-key/unavailable",
        "official-solution/official-solution","best-effort/best-effort","best-effort/unavailable"].includes(pair),
      "Invalid grading basis " + ref);
      if (row.answerBasis === "best-effort") {
        requireThat(text(row.missingEvidence) && Array.isArray(row.checkedUrls) && row.checkedUrls.length &&
          row.checkedUrls.every(link) && !row.keyUrl, "Document the missing answer " + ref);
        if (row.solutionBasis === "unavailable") {
          requireThat(!row.key && !row.solution && !row.solutionUrl, "Unexpected grading locator " + ref);
        }
      } else {
        requireThat(link(row.keyUrl) && text(row.key), "Missing grading locator " + ref);
      }
      if (row.solutionBasis === "official-solution") requireThat(link(row.solutionUrl) && (row.answerBasis === "official-key" || row.keyUrl === row.solutionUrl), "Missing official solution " + ref);
      else requireThat(text(row.reason), "Explain the solution basis " + ref);
      if (row.action === "correct") requireThat(text(row.previous) && text(row.reason), "Missing original decision " + ref);
      requireThat(p.status === "reviewed", "Incomplete paper " + paperId);
      ready.set(ref, { paper: p, row });
    });
  }
  return { ready, papers: run.papers, counts: { papers:papers.size, unknown, pending, gaps, verified:ready.size, published } };
}
