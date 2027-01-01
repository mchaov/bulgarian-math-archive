import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { detectFormat, download, excludedSource } from "../../tools/archive/http.mjs";
import { klasiraneEntry, klasiraneScope } from "../../tools/archive/klasirane.mjs";
import { discover } from "../../tools/discovery/pages.mjs";
import { canArchive, reviewScouting } from "../../tools/review/scouting.mjs";

const index = JSON.parse(readFileSync(new URL("../../sources/klasirane-resources.json", import.meta.url)));
const competition = code => index.competitions.find(c => c.code === code);
const firstRound = code => competition(code).years[0].rounds[0];
const listing = competition("KZ").url;
const { url: roundPage, groups } = firstRound("KZ");
const { questions, keys, video } = groups[0];

test("the approved snapshot covers the exact documents, rounds and editions, excluding video and lookup URLs", () => {
  const documents = new Set();
  for (const { code, url, years, source } of index.competitions) {
    assert.equal(klasiraneEntry(url).code, code);
    assert.equal(klasiraneEntry(source), undefined);
    for (const { year, rounds } of years) {
      for (const { round, year_label: yearLabel, url: page, groups } of rounds) {
        assert.equal(klasiraneEntry(page).round, round);
        for (const group of groups) {
          for (const role of ["questions", "keys"]) {
            const link = group[role];
            if (!link) continue;
            documents.add(link);
            assert.deepEqual(klasiraneEntry(link), {
              code, page: url, roundPage: page, round, year, yearLabel, group: group.group, role, video: group.video,
            });
            assert.equal(excludedSource(link), false);
          }
          if (group.video) assert.equal(klasiraneEntry(group.video), undefined);
          if (group.video_lookup) assert.equal(klasiraneEntry(group.video_lookup), undefined);
        }
      }
    }
  }
  assert.equal(documents.size, 10685);
  assert.equal(klasiraneScope(questions, [listing]), true);
  assert.equal(klasiraneScope(questions, [roundPage]), true);
  assert.equal(klasiraneScope(questions, [competition("EMT").url]), false);
});

test("discovery filters the full path, query, label, competition and year on indexed pages", async () => {
  const [result] = await discover({ pages: [{ url: roundPage }] }, {
    year: 2026,
    fetchImpl: async url => {
      assert.equal(url, roundPage);
      return new Response([
        [questions, "Задачи"], [keys, "Реш/Отг"], [groups[1].keys, "Списък на участниците"],
        [questions + "?results=1", "Задачи"], [listing + "/registration", "Задачи"], [video, "Решения"],
        [competition("KZ").years[1].rounds[0].groups[0].questions, "Задачи"],
        [firstRound("EMT").groups[0].keys, "Ключ"],
      ].map(([link, label]) => '<a href="' + link + '">' + label + "</a>").join(""));
    },
  });
  assert.equal(result.status, "checked");
  assert.deepEqual(result.links.map(x => [x.url, x.kind]), [[questions, "paper"], [keys, "key"]]);
});

test("unlisted URLs and changes of destination are refused before a second request", async () => {
  for (const url of [questions.replace("https:", "http:"), questions.replace(".com", ".com.example"),
    questions.replace("https://", "https://guest@"), questions + "?access_token=secret", questions + "?v=1",
    questions + ".pdf", listing + "/ranking", listing + "/registration", questions.replace("/2026/", "/2086/")]) {
    let fetched = false;
    await assert.rejects(() => download(url, () => { fetched = true; }, 1024));
    assert.equal(fetched, false);
  }
  for (const url of [keys, listing, questions + "?scores=1", "https://example.org/answers.pdf"]) {
    let calls = 0;
    await assert.rejects(() => download(questions, async () => {
      calls++;
      return Response.redirect(url);
    }, 1024), /Unsafe redirect/);
    assert.equal(calls, 1);
  }
});

test("extensionless routes keep PDF and ZIP bytes and reject error pages and misleading headers", async () => {
  const pdf = Buffer.from("%PDF-1.6\n%%EOF");
  const zip = Buffer.from("PK\x03\x04");
  const get = (bytes, type, name = "test", size = 1024) => download(questions, async () => new Response(bytes, {
    headers: { "content-type": type, "content-disposition": "attachment; filename=" + name },
  }), size);
  for (const [bytes, format] of [[pdf, "pdf"], [zip, "zip"]]) {
    const value = await get(bytes, "application/octet-stream");
    assert.equal(detectFormat(value), format);
    assert.deepEqual(value.bytes, bytes);
  }
  await assert.rejects(get("", "application/pdf"), /Empty/);
  await assert.rejects(get(pdf, "application/pdf", "paper", 4), /limit/);
  await assert.rejects(get(pdf, "application/pdf", "participants.pdf"), /Participant/);
  for (const [data, mime] of [["<html>404</html>", "text/html"], ["error", "application/pdf"],
    [zip, "application/pdf"], [pdf, "application/zip"], [pdf, "text/html"], ["GIF89a", "image/gif"]]) {
    await assert.rejects(get(data, mime), /mismatched format/);
  }
});

test("indexed decisions bind the current watch, session, role, year, final and selection", () => {
  const selection = competition("KBOM").url;
  const final = competition("BMO").url;
  const series = { id: "BMO", pages: [{ url: selection }, { url: final }], rounds: ["SELECTION", "FINAL"] };
  const url = firstRound("KBOM").groups[0].questions;
  const doc = {
    series: "BMO", url, referrer: selection, discovered: "2026-12-31", inspected: "2027-01-01",
    queuedOn: "2027-01-01", year: 2026, round: "SELECTION", kind: "paper",
    decision: "document", evidence: "First selection paper", next: "Read paper",
  };
  const review = (edits = {}, source = series) => reviewScouting({ version: 1, entries: [{ ...doc, ...edits }] }, [source]);
  const run = {
    filters: { series: "BMO", round: "SELECTION" }, watchPages: { BMO: [selection] }, candidates: [doc],
    checks: [{ series: "BMO", status: "checked", url: selection, links: [{ url }] }],
  };
  assert.equal(canArchive(run, review(), "BMO", url), true);
  assert.equal(canArchive(run, review({ evidence: "Revised" }), "BMO", url), false);
  assert.equal(canArchive(run, review({ decision: "rejected" }), "BMO", url), false);
  assert.equal(canArchive({ ...run, candidates: [] }, new Map(), "BMO", url), false);
  assert.equal(canArchive({ ...run, watchPages: { BMO: [final] } }, review(), "BMO", url), false);
  assert.equal(canArchive({ ...run, filters: { round: "FINAL" } }, review(), "BMO", url), false);
  for (const edits of [{ round: "FINAL" }, { year: 2025 }, { referrer: final }, { kind: "key" },
    { label: "Класиране" }, { url: firstRound("BMO").groups[0].questions, referrer: final }]) {
    assert.throws(() => review(edits), /Mismatched indexed/);
  }
  assert.throws(() => review({}, { ...series, pages: [{ url: final }] }), /Mismatched indexed/);
});
