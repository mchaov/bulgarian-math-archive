import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";
import { view } from "../../tools/archive-data.mjs";
import { archive } from "../../tools/archive/index.mjs";
import { inspect } from "../../tools/discovery/check.mjs";
import { root, save, session, sha256 } from "../../tools/discovery/session.mjs";
import { inspectReview } from "../../tools/review/index.mjs";
import { publish } from "../../tools/publication/index.mjs";
import { runReports } from "../../tools/reporting/index.mjs";
import { verify } from "../../tools/validation/verify.mjs";

const page = "https://example.org/";
const url = page + "booklet.html";
const videoSolution = "https://www.youtube.com/watch?v=AbC_dEf-123&list=PLabc&index=3&t=186s";
const series = { id: "TEST", name: "Пробен турнир", collectionIds: [1, 2], rounds: ["MAIN"] };
const problemId = "TEST-2027-1-01";
const gap = { position: "2", status: "missing-key", reason: "No key for this choice.", next: "Check for a grade 2 key." };

function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), "compilation-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  cpSync(join(root, "schemas"), join(base, "schemas"), { recursive: true });
  for (const name of ["collections", "classifications", "response-types"]) {
    const path = "catalog/" + name + ".json";
    save(base, path, view().load(path));
  }
  save(base, "catalog/competitions.json", { version: 1, competitions: [
    { ...series, fullName: series.name, aliases: [], category: "tournament", status: "active" },
  ] });
  save(base, "sources/websites.json", { version: 1, series: [
    { ...series, window: "декември", pages: [{ label: "Теми", url: page }] },
  ] });
  save(base, "sources/scouting.json", { version: 1, entries: [] });
  save(base, "sources/documents.json", { version: 1, documents: [] });
  save(base, "research/events.json", { version: 1, events: [] });
  save(base, "research/tracking.json", { version: 1, checks: {}, latest: {}, queue: {}, closedAliases: {},
    unreviewed: [], archived: [] });
  return base;
}

// Use the production validators and report generators with the isolated archive as their root.
function execute(base, tool, mode, staged) {
  const fs = view(staged, base);
  if (tool === "validation") return verify(fs);
  assert.equal(tool, "reporting");
  runReports(fs, { check: mode === "--check" });
}

test("one booklet compiles to two papers and replays without duplicating evidence or appearances", async t => {
  const base = fixture(t);
  // The fictitious booklet shares the illustration from the archive's worked example.
  const png = readFileSync(join(root, "assets/IS/2018/IS-2018-1-08.png"));
  const booklet = `<!doctype html><meta charset="utf-8"><h1>01.12.2027</h1>
    <img alt="Числова пирамида" src="data:image/png;base64,${png.toString("base64")}">
    <p>Всяка клетка съдържа сбора на двете под нея. Кое число е на върха?</p>
    <section>1. клас, № 1. Виж пирамидата. Отговор <b>16</b>.</section>
    <section>2. клас, № 1. Виж пирамидата. № 2. Колко е 5 + 2? А) 7 Б) 8</section>`;
  const fetchImpl = async target => {
    assert.ok([page, url].includes(target), "Only the index and booklet should be requested");
    return new Response(target === page ? '<a href="booklet.html">Теми 2027</a>' : booklet,
      { headers: { "content-type": "text/html" } });
  };
  for (const replay of [false, true]) {
    const { id } = await inspect(base, { series: series.id, year: "2027", round: "MAIN" }, { fetchImpl, log() {} });
    const file = await archive(base, { run: id, url }, fetchImpl);
    const run = session(base, id);
    const staged = join(base, run.path, "staged");
    const raw = readFileSync(join(base, file.path));
    const dom = new JSDOM(raw);
    const { document } = dom.window;
    const image = document.querySelector("img");
    const bytes = Buffer.from(image.src.split(",")[1], "base64");
    const asset = { id: problemId + ".png", path: "assets/TEST/2027/" + problemId + ".png",
      size: bytes.length, sha256: sha256(bytes), width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20),
      alt: image.alt, usage: "published", relatedIds: [problemId] };
    const original = { id: file.sha256, sha256: file.sha256, size: file.size, path: "raw/TEST/2027/booklet.html",
      mediaType: "text/html", inert: true, originalNames: ["booklet.html"], urls: [url], referrers: [page],
      series: [series.id], roles: ["question", "key"], rights: { status: "undocumented" } };
    for (const [path, content] of [[original.path, raw], [asset.path, bytes]]) {
      mkdirSync(dirname(join(staged, path)), { recursive: true });
      writeFileSync(join(staged, path), content);
    }
    save(staged, "sources/documents.json", { version: 1, documents: [original] });
    save(staged, "assets/manifest.json", { version: 1, assets: [asset] });
    const { alt, width, height } = asset;
    const problem = { id: problemId, title: "Числото на върха", topic: "Числова пирамида", type: "patterns",
      problemTypes: ["B2"], isWordProblem: false, statement: document.querySelector("p").textContent,
      responseType: "written", answer: document.querySelector("b").textContent,
      images: [{ assetId: asset.id, role: "question", alt, width, height }] };
    const papers = [], appearances = [];
    for (const grade of [1, 2]) {
      const primary = grade === 1;
      const paperId = "TEST-2027-MAIN-" + grade;
      const question = grade + ". клас, № 1";
      const grading = primary ? { answerBasis: "official-key", solutionBasis: "unavailable" }
        : { answerBasis: "best-effort", solutionBasis: "unavailable", videoSolution };
      appearances.push({ paperId, problemId, primary, position: "1", number: "1", ...grading,
        citations: [{ label: question, url, roles: primary ? ["question", "key"] : ["question"], documentId: file.sha256 }],
        ...(!primary && { presentation: { statement: problem.statement, responseType: "written",
          images: problem.images, answer: "No answer available" } }) });
      const status = primary ? "published" : "duplicate";
      const locators = primary ? { question, key: question } : { question, checkedUrls: [page, url], missingEvidence: "No grade 2 key." };
      const positions = [{ position: "1", problemId, status, ...locators }, ...(primary ? [] : [gap])];
      const dateLabel = document.querySelector("h1").textContent;
      papers.push({ id: paperId, year: 2027, roundCode: "MAIN", collectionIds: [grade], positions,
        date: "2027-12-01", dateLabel, documentIds: [file.sha256] });
      const row = replay ? { position: "1", id: problemId, status } : {
        position: "1", id: problemId, status: "verified", action: primary ? "add" : "repeat",
        reason: "No written solution.", duplicateCheck: "Compared the shared statement and figure.",
        visuallyChecked: true, ...grading, ...locators, questionUrl: url, ...(primary && { keyUrl: url }),
      };
      run.findings.papers.push({ paperId, series: series.id, round: "MAIN", collectionIds: [grade],
        period: dateLabel, url, status: "reviewed", numbers: positions.map(p => p.position),
        positions: [row, ...positions.slice(1)] });
    }
    dom.window.close();
    save(staged, "compiled/TEST/2027.json", { version: 1, language: "bg", competitionId: series.id, year: 2027,
      problems: [problem], appearances });
    save(staged, "sources/papers/TEST.json", { version: 1, competitionId: series.id, papers });
    // Keep source observation dates fixed even if the replay spans midnight.
    for (const entry of [...run.findings.checks, ...run.findings.archives]) entry.date = "2027-12-02";
    run.persist(run.findings);
    const { counts } = inspectReview(base, id);
    assert.equal(counts.gaps, 1);
    assert.equal(counts.verified, replay ? 0 : 2);
    const prepare = () => inspectReview(base, id, { prepare: true, execute });
    if (replay) {
      assert.equal(counts.published, 2);
      assert.throws(prepare, /Empty batch/);
    } else {
      const { batch } = prepare();
      assert.ok(batch.files.some(f => f.path === "summary.md"));
      assert.ok(!existsSync(join(base, "summary.md")));
      assert.ok(!existsSync(join(staged, "research/summary.md")));
      const summary = readFileSync(join(staged, "summary.md"), "utf8");
      assert.match(summary, /\| Distinct problems \| 1 \|/);
      assert.match(summary, /\| No confirmed answer \| 1 \| 50\.00% \|/);
      runReports(view(join(run.path, "staged"), base), { check: true });
      const { digest: approval } = publish(base, id, { execute });
      assert.equal(publish(base, id, { execute, approval }).changes, 2);
      assert.equal(readFileSync(join(base, "summary.md"), "utf8"), summary);
      writeFileSync(join(base, "summary.md"), "outdated");
      assert.throws(() => runReports(view(undefined, base), { check: true }), /Stale report .*summary\.md/);
      assert.equal(readFileSync(join(base, "summary.md"), "utf8"), "outdated");
      runReports(view(undefined, base));
      assert.equal(readFileSync(join(base, "summary.md"), "utf8"), summary);
    }
    const { data, totals } = verify(view(undefined, base));
    assert.deepEqual([totals.documents, totals.assets, totals.problems, totals.appearances, totals.repeats,
      totals.pendingPositions], [1, 1, 1, 2, 1, 1]);
    assert.deepEqual(data.tracking.queue["TEST-2027-MAIN-2"].positions, [gap]);
    assert.equal(data.tracking.archived.length, 1);
    assert.equal(data.editions[0].problems[0].id, problemId);
    assert.equal(data.editions[0].problems[0].answer, "16");
    assert.equal(data.editions[0].problems[0].type, "patterns");
    for (const appearance of data.editions[0].appearances) {
      assert.equal(appearance.problemId, problemId);
      assert.equal(appearance.citations[0].documentId, data.tracking.archived[0].sha256);
    }
    assert.deepEqual(data.editions[0].appearances.map(a => a.videoSolution), [undefined, videoSolution]);
    assert.equal(data.editions[0].appearances[1].presentation.answer, "No answer available");
    assert.deepEqual(readFileSync(join(base, original.path)), Buffer.from(booklet));
    assert.deepEqual(readFileSync(join(base, asset.path)), png);
  }
});
