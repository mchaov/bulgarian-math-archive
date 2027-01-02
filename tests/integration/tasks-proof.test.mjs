import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, unlinkSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileHash, json, save, sha256, workPath } from "../../tools/discovery/session.mjs";
import { checkRun, clean, committed, git, head, proof, sessions } from "../../tools/tasks/proof.mjs";

const series = "EX", source = "https://example.org/questions.pdf", document = Buffer.from([0, 10, 0xff]);
const task = { type: "research", scope: ["summary.md", "raw/EX/"], steps: [
  { slice: { series, year: 2027, targetRound: "MAIN", groups: [{ questions: source }] } },
] };
const runs = ["2027-01-03-01", "2027-01-03-02"];
const findings = id => ({ id, filters: { series, year: 2027 }, started: "2027-01-03", checks: [], events: [],
  archives: [], papers: [], notes: [] });

function commit(base) {
  git(base, "add", "--all");
  git(base, "-c", "user.name=Tester", "-c", "user.email=test@example.org", "commit", "--no-gpg-sign", "-qm", "Fixture");
  return head(base);
}

function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), "archive-proof-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  git(base, "init", "-q");
  git(base, "config", "core.autocrlf", "false");
  git(base, "config", "core.hooksPath", ".git/no-hooks");
  writeFileSync(join(base, ".gitignore"), "/.work/\n");
  writeFileSync(join(base, "summary.md"), "# Initial\n");
  save(base, "sources/websites.json", { series: [{ id: series }] });
  return { base, start: commit(base) };
}

// Build the same three files a publisher retains after the live files change.
function publishFixture(base, id, updates) {
  const run = findings(id), dir = workPath(id);
  const files = Object.entries(updates).map(([path, value]) => {
    const beforeSha256 = fileHash(base, path);
    mkdirSync(dirname(join(base, path)), { recursive: true });
    writeFileSync(join(base, path), value);
    if (path.startsWith("raw/")) {
      run.archives.push({ series, url: source, sha256: sha256(value) });
      run.papers.push({ series, paperId: "EX-2027-MAIN-1", round: "MAIN",
        positions: [{ position: "2а", status: "verified", action: "repeat", id: "EX-2025-2" }] });
    }
    return { path, beforeSha256, afterSha256: sha256(value) };
  });
  save(base, dir + "/findings.json", run);
  const findingsSha256 = fileHash(base, dir + "/findings.json");
  save(base, dir + "/batch.json", { version: 1, baseline: sha256("baseline"), files, findingsSha256 });
  const digest = sha256(JSON.stringify([id, fileHash(base, dir + "/batch.json"), findingsSha256]));
  save(base, dir + "/publication.json", { digest, date: run.started, files: files.length });
  return { run: id, digest };
}

test("committed scope covers every commit even when later reverted and checks whitespace", t => {
  const { base, start } = fixture(t);
  const general = { type: "general", scope: ["summary.md"] };
  clean(base);
  assert.deepEqual(proof(base, general, start, start).paths, []);
  const outside = join(base, "outside.md");
  writeFileSync(outside, "unrelated\n");
  assert.throws(() => clean(base), /pending files/);
  commit(base);
  unlinkSync(outside);
  const end = commit(base);
  assert.throws(() => committed(base, general, start, end), /Out of task scope/);
  const broad = { type: "general", scope: ["outside.md"] };
  assert.deepEqual(committed(base, broad, start, end).paths, []);
  assert.throws(() => committed(base, broad, end, start), /Divergent/);
  writeFileSync(join(base, "summary.md"), "# Whitespace   \n");
  const bad = commit(base);
  assert.throws(() => proof(base, general, end, bad), /diff --check/);
});

test("consecutive publications share a commit, preserve original bytes and cannot replay", t => {
  const { base, start } = fixture(t);
  const a = publishFixture(base, runs[0], { "summary.md": "first\n", "raw/EX/тема.pdf": document });
  const b = publishFixture(base, runs[1], { "summary.md": "second\n" });
  assert.deepEqual(sessions(base, task, runs).publications, [a, b]);
  assert.throws(() => proof(base, task, start, start, runs), /Uncommitted/);
  const end = commit(base);
  const result = proof(base, task, start, end, runs);
  assert.deepEqual(result.commits, [end]);
  assert.deepEqual(result.paths, ["raw/EX/тема.pdf", "summary.md"]);
  assert.equal(result.archives.get(source), sha256(document));
  assert.deepEqual(result.actions.get('["EX-2027-MAIN-1","2а"]'), { action: "repeat", id: "EX-2025-2" });
  assert.throws(() => proof(base, task, start, end, runs.toReversed()), /previous bytes/);
  assert.throws(() => proof(base, task, start, end), /differ from linked/);
  writeFileSync(join(base, "raw/EX/extra.txt"), "not in a batch\n");
  const extra = commit(base);
  assert.throws(() => proof(base, task, end, extra), /Unsupported archive path/);
  assert.throws(() => sessions(base, task, [...runs, runs[0]]), /Duplicate/);
  const path = workPath(runs[0]) + "/findings.json";
  save(base, path, { ...json(base, path), notes: [{ series }] });
  assert.throws(() => sessions(base, task, runs), /changed session/);
});

test("uncommitted and altered material cannot prove archive changes", t => {
  const { base, start } = fixture(t);
  publishFixture(base, runs[0], { "summary.md": "published\n" });
  writeFileSync(join(base, "summary.md"), "modified\n");
  const end = commit(base);
  assert.throws(() => proof(base, task, start, end, [runs[0]]), /differ from linked/);
  unlinkSync(join(base, workPath(runs[0]), "publication.json"));
  assert.throws(() => sessions(base, task, [runs[0]]), /Incomplete publication/);
});

test("link only matching sessions and account for reviewed no-change outcomes", t => {
  const { base } = fixture(t), run = runs[0];
  const path = workPath(run) + "/findings.json";
  save(base, path, findings(run));
  assert.equal(checkRun(base, task, run).id, run);
  assert.throws(() => checkRun(base, { type: "general" }, run), /Only archive tasks/);
  assert.deepEqual(sessions(base, task, [run]).publications, [{ run, digest: fileHash(base, path), unchanged: true }]);
  save(base, workPath(run) + "/staged/research/tracking.json", {});
  assert.throws(() => sessions(base, task, [run]), /Unfinished session/);
  save(base, path, { ...findings(run), filters: { series, year: 2026 } });
  assert.throws(() => checkRun(base, task, run), /Wrong session/);
  mkdirSync(join(base, ".work/.publication"));
  assert.throws(() => sessions(base, task, []), /recovery/);
});

test("a ledger link must concern the assigned paper even in the same edition and round", t => {
  const { base } = fixture(t), run = runs[0];
  const paperId = "EX-2027-MAIN-1";
  const ledger = { ...task, source: { kind: "ledger", series, year: 2027, targetRound: "MAIN", blocker: "missing-key" },
    steps: [{ id: "S001", paper: { paperId, positions: ["1"], published: {},
      blockers: ["missing-key"], documentIds: [], links: [source] } }] };
  const f = findings(run);
  f.papers.push({ series, paperId, round: "MAIN" });
  save(base, workPath(run) + "/findings.json", f);
  assert.equal(checkRun(base, ledger, run).id, run);
  f.papers[0].paperId = "EX-2027-MAIN-2";
  save(base, workPath(run) + "/findings.json", f);
  assert.throws(() => checkRun(base, ledger, run), /Out-of-scope paper/);
});
