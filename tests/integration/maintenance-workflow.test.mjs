import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { inspect } from "../../tools/discovery/check.mjs";
import { fileHash, safe, json, save, session, workPath } from "../../tools/discovery/session.mjs";
import { archive } from "../../tools/archive/index.mjs";
import { inspectReview } from "../../tools/review/index.mjs";
import { allowed } from "../../tools/publication/files.mjs";
import { publish } from "../../tools/publication/index.mjs";
import { recover } from "../../tools/publication/transaction.mjs";

const url = "https://example.org/";
const questionUrl = url + "source.pdf";
const series = { id: "IS", pages: [{ url }], rounds: ["MAIN"], collectionIds: [1, 2] };
const row = { position: "13а", status: "verified", action: "add", id: "IS-2027-1-13a", question: "с. 1", questionUrl,
  key: "с. 1", keyUrl: questionUrl, answerBasis: "official-key", solutionBasis: "best-effort", reason: "Only a key.",
  duplicateCheck: "Searched by statement", visuallyChecked: true };
const paper = { paperId: "IS-2027-MAIN-1", series: "IS", collectionIds: [1], round: "MAIN", period: "04.12.2027", url,
  status: "reviewed", numbers: [row.position], positions: [row] };
const appearance = { paperId: paper.paperId, position: row.position, number: row.position, problemId: row.id,
  answerBasis: row.answerBasis, solutionBasis: row.solutionBasis, primary: true,
  citations: [{ url: questionUrl, label: "с. 1", roles: ["question", "key"] }] };
const edition = { version: 1, language: "bg", competitionId: "IS", year: 2027, problems: [{ id: row.id, answer: "16" }],
  appearances: [appearance] };
const register = { papers: [{ id: paper.paperId, positions: [{ position: row.position, status: "published", problemId: row.id,
  question: row.question, key: row.key }], collectionIds: [1], dateLabel: paper.period, roundCode: "MAIN" }] };
const run = "2027-12-05-01";
const path = workPath(run);
const staged = path + "/staged/";
const findings = { id: run, started: "2027-12-05", filters: {}, checks: [], archives: [], papers: [paper], events: [], notes: [] };
const tracking = { version: 1, checks: {}, latest: {}, queue: {}, closedAliases: {}, unreviewed: [], archived: [] };
const compiled = "compiled/IS/2027.json";
const papers = "sources/papers/IS.json";
const execute = () => {};

function baseFor(t) {
  const base = mkdtempSync(join(tmpdir(), "archive-test-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  save(base, "sources/websites.json", { version: 1, series: [series] });
  save(base, "sources/scouting.json", { version: 1, entries: [] });
  save(base, "sources/documents.json", { version: 1, documents: [] });
  save(base, "research/tracking.json", tracking);
  save(base, "research/events.json", { version: 1, events: [] });
  return base;
}

function prepare(t, { updateSummary = false } = {}) {
  const base = baseFor(t);
  save(base, path + "/findings.json", findings);
  save(base, staged + compiled, edition);
  save(base, staged + papers, register);
  writeFileSync(join(base, "summary.md"), "# Previous summary\n");
  if (updateSummary) writeFileSync(join(base, staged, "summary.md"), "# Updated summary\n");
  inspectReview(base, run, { prepare: true, execute });
  return { base, approval: publish(base, run, { execute }).digest };
}

test("failed pages resume, successful pages wait for a fresh run and only approved hosts download", async t => {
  const base = baseFor(t);
  const seen = [];
  const deps = { log() {}, fetchImpl: async path => {
    seen.push(path);
    if (seen.length === 1) return new Response("", { status: 503 });
    return new Response('<a href="source.pdf">Тема 2027</a><a href="https://another.example/solution">Решение</a>');
  } };
  const failed = await inspect(base, { series: "IS" }, deps);
  assert.equal(failed.checks[0].status, "failed");
  const sessionId = failed.id;
  const checked = await inspect(base, { run: sessionId }, deps);
  assert.equal(checked.checks[0].status, "checked");
  await inspect(base, { run: sessionId }, deps);
  await assert.rejects(() => inspect(base, { run: sessionId, year: "2026" }, deps));
  await assert.rejects(() => archive(base, { run: sessionId, url: "https://another.example/solution" }, deps.fetchImpl));
  await assert.rejects(() => archive(base, { run: sessionId, url: url + "other.pdf" }, deps.fetchImpl));
  assert.deepEqual(seen, [url, url]);
  const download = text => archive(base, { run: sessionId, url: questionUrl }, async () => new Response("%PDF-" + text));
  const first = await download("one");
  assert.equal((await download("one")).path, first.path);
  assert.notEqual((await download("two")).path, first.path);
  assert.equal(session(base, sessionId).findings.archives.length, 2);
  assert.equal(readFileSync(safe(base, first.path), "utf8"), "%PDF-one");
  assert.equal(existsSync(join(base, "raw")), false);
  inspectReview(base, sessionId, { prepare: true, execute });
  const result = json(base, workPath(sessionId) + "/staged/research/tracking.json");
  assert.equal(result.archived.length, 0);
  assert.equal(result.unreviewed.length, 2);
  assert.equal(result.checks.IS[url].status, "checked");
});

test("dry runs leave the live files intact and only an exact approval promotes the batch", t => {
  const { base, approval } = prepare(t);
  assert.equal(fileHash(base, compiled), null);
  assert.throws(() => publish(base, run, { approval: "wrong", execute }), /Approval/);
  const calls = [];
  const result = publish(base, run, { approval, execute: (cwd, ...args) => calls.push(args) });
  assert.equal(result.dryRun, false);
  assert.deepEqual(calls, [["validation", "--overlay", staged.slice(0, -1)], ["validation"], ["reporting", "--check"]]);
  assert.deepEqual(json(base, compiled), edition);
  assert.throws(() => publish(base, run, { approval, execute }), /Already published/);
});

test("only the exact root summary path is publishable among root Markdown files", () => {
  assert.ok(allowed("summary.md"));
  for (const name of ["SUMMARY.md", "research/summary.md", "README.md", "AGENTS.md", "CONTRIBUTING.md"]) {
    assert.ok(!allowed(name), name);
  }
});

test("approval is stale after edits to staging, findings or the archive baseline", t => {
  for (const name of [staged + compiled, path + "/findings.json", "sources/websites.json", "summary.md"]) {
    const { base, approval } = prepare(t);
    save(base, name, { changed: true });
    assert.throws(() => publish(base, run, { approval, execute }), /Stale batch/);
    assert.equal(fileHash(base, compiled), null);
  }
});

test("failed final verification undoes replacements and new files", t => {
  const { base, approval } = prepare(t, { updateSummary: true });
  const track = "research/tracking.json";
  const old = fileHash(base, track);
  assert.throws(() => publish(base, run, { approval, execute: (_, tool, mode) => {
    if (mode === "--check") throw Error("report mismatch");
  } }), /report mismatch/);
  assert.equal(fileHash(base, compiled), null);
  assert.equal(fileHash(base, track), old);
  assert.equal(readFileSync(join(base, "summary.md"), "utf8"), "# Previous summary\n");
  assert.equal(fileHash(base, path + "/publication.json"), null);
  assert.ok(publish(base, run, { approval, execute }));
  assert.equal(readFileSync(join(base, "summary.md"), "utf8"), "# Updated summary\n");
});

test("interrupted publication requires explicit recovery, preserving external edits", t => {
  const { base, approval } = prepare(t);
  const { files } = json(base, path + "/batch.json");
  save(base, ".work/.publication/journal.json", { id: run, digest: approval, files });
  assert.throws(() => publish(base, run, { approval, execute }), /recovery/);
  save(base, compiled, { external: true });
  assert.throws(() => recover(base, run), /External edit/);
  assert.deepEqual(json(base, compiled), { external: true });
  save(base, compiled, edition);
  recover(base, run);
  assert.equal(fileHash(base, compiled), null);
});

test("path traversal, unreviewed changes and mismatched evidence cannot be staged", t => {
  const base = baseFor(t);
  for (const path of ["../wrong", "/external", "X:/external", "a\\b", "raw/CON.pdf"]) assert.throws(() => safe(base, path));
  assert.throws(() => workPath("2027-02-29-01"));
  save(base, path + "/findings.json", findings);
  save(base, staged + compiled, edition);
  save(base, staged + papers, register);
  const attempt = () => inspectReview(base, run, { prepare: true, execute });
  save(base, staged + compiled, { ...edition, appearances: [{ ...appearance, citations: [] }] });
  assert.throws(attempt, /Evidence mismatch/);
  save(base, staged + compiled, edition);
  save(base, path + "/findings.json", { ...findings, papers: [] });
  assert.throws(attempt, /Evidence mismatch/);
  save(base, path + "/findings.json", findings);
  save(base, staged + "tools/change.mjs", {});
  assert.throws(attempt, /Unexpected staged/);
});

test("a video solution must match the link reviewed for the same position", t => {
  const base = baseFor(t);
  const videoSolution = "https://youtu.be/AbC_dEf-123?t=30";
  save(base, staged + compiled, { ...edition, appearances: [{ ...appearance, videoSolution }] });
  save(base, staged + papers, register);
  const attempt = () => inspectReview(base, run, { prepare: true, execute });
  save(base, path + "/findings.json", findings);
  assert.throws(attempt, /Evidence mismatch/);
  const reviewed = { ...paper, positions: [{ ...row, videoSolution }] };
  save(base, path + "/findings.json", { ...findings, papers: [reviewed] });
  assert.equal(attempt().counts.verified, 1);
});

test("repeats and corrections protect stable IDs, inherited content and original positions", t => {
  const base = baseFor(t);
  const old = { ...appearance, primary: false, position: "14", number: "14" };
  const duplicate = { ...row, position: "14", action: "repeat" };
  const next = { ...edition, appearances: [appearance, old] };
  const updated = {
    ...paper, numbers: [row.position, "14"],
    positions: [{ id: row.id, position: row.position, status: "published" }, duplicate],
  };
  const p = register.papers[0];
  const both = { papers: [{ ...p, positions: [...p.positions, { ...p.positions[0], position: "14", status: "duplicate" }] }] };
  save(base, compiled, edition);
  save(base, papers, register);
  save(base, staged + compiled, next);
  save(base, staged + papers, both);
  save(base, path + "/findings.json", { ...findings, papers: [updated] });
  const attempt = () => inspectReview(base, run, { prepare: true, execute });
  save(base, staged + compiled, { ...next, appearances: [{ ...appearance, problemId: "WRONG" }, old] });
  assert.throws(attempt, /identity/);
  save(base, staged + compiled, next);
  save(base, staged + papers, { papers: [{ ...p, positions: both.papers[0].positions, dateLabel: "2026" }] });
  assert.throws(attempt, /register/);
  save(base, staged + papers, both);
  assert.equal(attempt().counts.verified, 1);
  const { digest: approval } = publish(base, run, { execute });
  publish(base, run, { approval, execute });
  const nextRun = "2027-12-06-02";
  const nextPath = workPath(nextRun);
  const changed = { ...next, problems: [{ id: row.id, answer: "18" }] };
  save(base, nextPath + "/staged/" + compiled, changed);
  const correction = { ...row, action: "correct", previous: "16", reason: "Published correction" };
  const correctionPaper = { ...updated, positions: [correction, { ...duplicate, status: "duplicate" }] };
  save(base, nextPath + "/findings.json", { ...findings, id: nextRun, papers: [correctionPaper] });
  const correct = () => inspectReview(base, nextRun, { prepare: true, execute });
  assert.throws(correct, /Evidence mismatch/);
  correctionPaper.positions[1] = { ...correction, position: "14" };
  save(base, nextPath + "/findings.json", { ...findings, id: nextRun, papers: [correctionPaper] });
  assert.equal(correct().counts.verified, 2);
});

test("review binds an unanswered repeat to its own presentation until a key is found", t => {
  const base = baseFor(t);
  save(base, compiled, edition);
  save(base, papers, register);
  const basis = { answerBasis: "best-effort", solutionBasis: "unavailable" };
  const repeat = { ...row, ...basis, position: "14", action: "repeat", key: undefined, keyUrl: undefined,
    checkedUrls: [url], missingEvidence: "No key", reason: "Independent answer unconfirmed" };
  const context = { ...paper, numbers: [row.position, "14"],
    positions: [{ id: row.id, position: row.position, status: "published" }, repeat] };
  const original = register.papers[0];
  const entry = { ...original.positions[0], position: "14", status: "duplicate", key: undefined };
  const both = { papers: [{ ...original, positions: [...original.positions, entry] }] };
  save(base, path + "/findings.json", { ...findings, papers: [context] });
  save(base, staged + papers, both);
  const alternate = { ...appearance, ...basis, position: "14", number: "14", primary: false,
    citations: [{ url: questionUrl, label: "с. 1", roles: ["question"] }] };
  const next = { ...edition, appearances: [appearance, alternate] };
  const attempt = () => inspectReview(base, run, { prepare: true, execute });
  save(base, staged + compiled, next);
  assert.throws(attempt, /answer marker mismatch/);
  alternate.presentation = { statement: "Намерете числото.", responseType: "written",
    images: [], answer: "No answer available" };
  save(base, staged + compiled, next);
  assert.equal(attempt().counts.verified, 1);
  const { digest: approval } = publish(base, run, { execute });
  publish(base, run, { approval, execute });

  const nextRun = "2027-12-06-02", nextPath = workPath(nextRun);
  context.positions[1] = { ...row, position: "14", action: "correct",
    previous: alternate.presentation.answer, reason: "Official key located" };
  entry.key = row.key;
  const corrected = { ...appearance, position: "14", number: "14", primary: false };
  save(base, nextPath + "/findings.json", { ...findings, id: nextRun, papers: [context] });
  save(base, nextPath + "/staged/" + papers, both);
  save(base, nextPath + "/staged/" + compiled, { ...edition, appearances: [appearance, corrected] });
  assert.equal(inspectReview(base, nextRun, { prepare: true, execute }).counts.verified, 1);
});

test("a draft or a later watch-list change cannot authorize an earlier check", async t => {
  const base = baseFor(t);
  const external = "https://different.example/source.pdf";
  const original = await inspect(base, { series: "IS" }, {
    log() {}, fetchImpl: async () => new Response('<a href="' + external + '">Тема</a>'),
  });
  const updated = { version: 1, series: [{ ...series, pages: [{ url }, { url: "https://different.example/" }] }] };
  save(base, workPath(original.id) + "/staged/sources/websites.json", updated);
  const blocked = () => archive(base, { run: original.id, url: external }, () => assert.fail("Unapproved fetch"));
  await assert.rejects(blocked, /needs approval/);
  save(base, "sources/websites.json", updated);
  await assert.rejects(blocked, /reviewed URL/);
  await assert.rejects(() => inspect(base, { run: original.id }, { fetchImpl: () => assert.fail("Unexpected fetch") }),
    /Watch list changed/);
});
