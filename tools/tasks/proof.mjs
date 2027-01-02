import { existsSync } from "node:fs";
import { activeSeries, check, day, fileHash, json, safe, sha256, workPath } from "../discovery/session.mjs";
import { allowed, list, mutable } from "../publication/files.mjs";
import { review } from "../review/findings.mjs";
import { slices } from "./generate.mjs";
import { blobHashes, history, inScope } from "./git.mjs";
export { git, head, clean } from "./git.mjs";

function scope(base, task) {
  check(task.type === "ingestion" || task.type === "research", "Only archive tasks can link sessions");
  return slices(base, task);
}

export function checkRun(base, task, run, planned = scope(base, task)) {
  const findings = json(base, workPath(run) + "/findings.json");
  const { series, year, round, indexed } = findings.filters;
  const matches = planned.filter(s => s.series === series && (!year || !s.year || s.year === year) &&
    (!round || !s.targetRound || s.targetRound === round));
  check(findings.id === run && /^[A-Z]+$/.test(series) && series !== "EKP" && matches.length,
    "Wrong session, competition, edition or round " + run);
  for (const key of ["checks", "archives", "comparisons", "events", "papers", "notes", "candidates"]) {
    check((findings[key] ?? []).every(row => row.series === series), "Unrelated session rows " + run);
  }
  for (const event of findings.events) check(matches.some(s => (!s.year || s.year === event.year) &&
    (!s.targetRound || s.targetRound === event.round)), "Out-of-scope event " + run);
  for (const paper of findings.papers) {
    check(paper.paperId.startsWith(series + "-") && (!round || round === paper.round) && matches.some(s => {
      if (s.targetRound && s.targetRound !== paper.round) return false;
      if (task.source?.kind === "ledger") return s.groups.some(g => g.paperId === paper.paperId);
      // An indexed paper may supply a different printed year. The slice audit then requires evidence.
      return task.source?.kind === "indexed" || !s.year || paper.paperId.split("-")[1] === String(s.year);
    }), "Out-of-scope paper " + paper.paperId);
  }
  if (task.source?.kind === "indexed") {
    check(!indexed || indexed === task.source.code, "Wrong source index " + run);
    const urls = new Set(matches.flatMap(s => s.groups.flatMap(g => [g.questions, g.keys])));
    for (const d of [...findings.archives, ...findings.comparisons ?? []]) {
      if (indexed || new URL(d.url).hostname.replace(/^www\./, "") === "klasirane.com") {
        check(urls.has(d.url), "Unrelated indexed document " + d.url);
      }
    }
  }
  return findings;
}

const digestPattern = /^[a-f0-9]{64}$/;

function readSessions(base, task, runs, batches) {
  check(!existsSync(safe(base, ".work/.publication")), "Publication recovery required");
  check(new Set(runs).size === runs.length, "Duplicate linked session");
  const archives = new Map(), actions = new Map(), publications = [];
  const planned = runs.length && scope(base, task);
  for (const run of runs) {
    const dir = workPath(run);
    const findings = checkRun(base, task, run, planned);
    const findingsHash = fileHash(base, dir + "/findings.json");
    const batchHash = fileHash(base, dir + "/batch.json");
    const receipt = dir + "/publication.json";
    if (!batchHash && !existsSync(safe(base, receipt))) {
      const { counts } = review(findings, activeSeries(base));
      check(!findings.registration && !counts.verified && !counts.pending && !findings.archives.length &&
        !list(base, dir + "/staged").length,
        "Unfinished session " + run);
      publications.push({ run, digest: findingsHash, unchanged: true });
      continue;
    }
    check(batchHash && existsSync(safe(base, receipt)), "Incomplete publication " + run);
    const batch = json(base, dir + "/batch.json"), published = json(base, receipt);
    const digest = sha256(JSON.stringify([run, batchHash, findingsHash]));
    check(batch.version === 1 && digestPattern.test(batch.baseline) && batch.findingsSha256 === findingsHash &&
      published.digest === digest && day(published.date) && Array.isArray(batch.files) && batch.files.length &&
      published.files === batch.files.length, "Invalid publication receipt or changed session " + run);
    const seen = new Set();
    for (const { path, beforeSha256, afterSha256 } of batch.files) {
      inScope(base, task, path);
      check(allowed(path) && !seen.has(path.toLowerCase()) && beforeSha256 !== afterSha256 &&
        (beforeSha256 === null || (mutable(path) && digestPattern.test(beforeSha256))) &&
        digestPattern.test(afterSha256), "Invalid publication file " + path);
      seen.add(path.toLowerCase());
    }
    batches.push(batch.files);
    publications.push({ run, digest });
    for (const { url, sha256: id } of findings.archives) {
      check(digestPattern.test(id) && (!archives.has(url) || archives.get(url) === id), "Conflicting original " + url);
      archives.set(url, id);
    }
    for (const paper of findings.papers) for (const row of paper.positions) {
      if (row.status !== "verified") continue;
      const key = JSON.stringify([paper.paperId, row.position]);
      if (actions.has(key)) check(actions.get(key).id === row.id && row.action === "correct", "Conflicting action " + key);
      else actions.set(key, { action: row.action, id: row.id });
    }
  }
  return { archives, actions, publications };
}

export const sessions = (base, task, runs) => readSessions(base, task, runs, []);

// Consecutive publications can share a commit. Match intermediate hashes at each
// handoff and require the complete before/after transition in that commit.
function matchBatches(base, changes, batches) {
  const archive = changes.map(files => files.filter(({ path }) => {
    const managed = allowed(path);
    check(managed || !/^(?:raw|assets|compiled|sources|catalog|research)\//i.test(path),
      "Unsupported archive path " + path);
    return managed;
  }));
  const hashes = blobHashes(base, archive.flat());
  let index = 0;
  for (const files of archive) {
    const current = new Map();
    for (const f of files) {
      check(["000000", "100644"].includes(f.oldMode) && f.newMode === "100644", "Unexpected archive mode " + f.path);
      current.set(f.path, hashes.get(f.before));
    }
    while (files.some(f => current.get(f.path) !== hashes.get(f.after))) {
      check(index < batches.length, "Committed archive changes differ from linked publications");
      for (const { path, beforeSha256, afterSha256 } of batches[index++]) {
        check(current.get(path) === beforeSha256, "Mismatched publication path or previous bytes " + path);
        current.set(path, afterSha256);
      }
    }
  }
  check(index === batches.length, "Uncommitted publication or replayed session");
}

export function committed(base, task, start, end) {
  const { commits, paths } = history(base, task, start, end);
  return { commits, paths };
}

export function proof(base, task, start, end, runs = []) {
  const batches = [];
  const evidence = readSessions(base, task, runs, batches);
  const { commits, paths, changes } = history(base, task, start, end);
  if (task.type !== "general") matchBatches(base, changes, batches);
  return { commits, paths, ...evidence };
}
