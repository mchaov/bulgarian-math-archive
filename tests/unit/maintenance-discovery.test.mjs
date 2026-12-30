import { test } from "node:test";
import assert from "node:assert/strict";
import { download, sourceURL, detectFormat } from "../../tools/archive/http.mjs";
import { discover } from "../../tools/discovery/pages.mjs";
import { canArchive, candidateDocuments, reviewScouting } from "../../tools/review/scouting.mjs";

const url = "https://example.org/2027/";
const paper = url + "paper.pdf";
const series = { id: "IS", pages: [{ url }], rounds: ["MAIN"] };
const doc = {
  series: "IS", url: paper, referrer: url, discovered: "2027-01-01", inspected: "2027-01-02",
  queuedOn: "2027-01-01", year: 2027, round: "MAIN", kind: "paper",
  decision: "document", evidence: "First page", next: "Check key",
};
const review = (...entries) => reviewScouting({ version: 1, entries }, [series]);

test("only monitored pages load, links are scoped and public leads deduplicated", async () => {
  const calls = [];
  const [check] = await discover(series, {
    fetchImpl: async path => {
      calls.push(path);
      return new Response(
        '<script src="/other"></script><a href="paper.pdf#page=1">Задачи 2027</a>' +
        '<a href="paper.pdf#page=2">Задачи</a><a href="answers.doc">Ключ</a>' +
        '<a href="correction">Поправка към задачите</a><a href="/news">Календар</a>' +
        '<a href="winners.pdf">Класиране за 2. клас</a><a href="plan">Списък на участниците</a>' +
        '<a href="old">Задачи 2026</a><a href="final">Финал 2027</a>' +
        '<a href="http://127.0.0.1/x">Задачи</a><a href="/year/?authkey=x">Задачи</a>' +
        '<a href="bad.pdf?bad=%cf">Задачи</a><a href="javascript:alert(1)">Задачи</a>' +
        '<a href="1.pdf">1</a><a href="archive">2027 г.</a>'
      );
    }, year: 2027, round: "MAIN", known: [paper + "#page=4"],
  });
  assert.deepEqual(calls, [url]);
  assert.equal(check.status, "checked");
  assert.deepEqual(check.links.map(x => x.kind), ["paper", "key", "correction", "announcement", "paper", "index"]);
  assert.deepEqual(check.links[0], { url: paper, label: "Задачи 2027", kind: "paper", known: true });
});

test("inaccessible pages, unsafe redirects and dynamic sources are not clean checks", async () => {
  const responses = [
    new Response("", { status: 503 }), Response.redirect("https://outside.example/"),
    Response.redirect("http://example.org/"), new Response("<html><script>window.location.href='other'</script></html>"),
    new Response("%PDF-1.6 original"), Response.redirect(url + "events/"), new Response('<a href="key.pdf">Ключ</a>'),
  ];
  const pages = Array.from({ length: 6 }, (_, index) => ({ url: url + index }));
  const result = await discover({ ...series, pages }, { fetchImpl: async () => responses.shift() });
  assert.deepEqual(result.map(c => c.status), ["failed", "failed", "failed", "manual", "manual", "checked"]);
  assert.equal(result[5].links[0].url, url + "events/key.pdf");
});

test("block private, signed, local or unsafe URLs", () => {
  for (const candidate of ["https://localhost/", "https://127.0.0.1/", "file:///test.pdf", url + "?authkey=x",
    "https://guest@example.org/", "https://printer.local/path", "ftp://example.org/"]) {
    assert.throws(() => sourceURL(candidate));
  }
});

test("oversized and empty downloads fail, HTML responses cannot replace a PDF", async () => {
  await assert.rejects(() => download(url, async () => new Response("large"), 4), /limit/);
  await assert.rejects(() => download(url, async () => new Response(""), 40), /Empty/);
  await assert.rejects(() => download(url + "results", () => assert.fail(), 40), /Participant/);
  assert.throws(() => detectFormat({ url: paper, bytes: Buffer.from("<html>404</html>"), type: "text/html" }));
  assert.equal(detectFormat({ url: paper, bytes: Buffer.from("%PDF-1.4"), type: "" }), "pdf");
});

test("equivalent Cyrillic escapes and page fragments form one scouting identity", () => {
  const candidate = { ...doc, url: url + "година" };
  assert.throws(() => review(candidate, { ...doc, url: new URL(candidate.url).href.toLowerCase() + "#top" }), /duplicate/);
  assert.throws(() => review({ ...doc, url: "https://new.example/paper.pdf" }), /monitored host/);
  assert.equal(review({ ...doc, url: "https://new.example/paper.pdf", decision: "needs-approval" }).size, 1);
  assert.throws(() => review({ ...doc, url: url + "results" }), /Ineligible/);
});

test("queues use archived evidence and the date of the latest suspected revision", () => {
  const archived = [{ series: doc.series, url: paper, date: doc.inspected }];
  assert.deepEqual(candidateDocuments(review(doc), {}, archived), []);
  const revised = { ...doc, inspected: "2027-01-04", queuedOn: "2027-01-03" };
  assert.deepEqual(candidateDocuments(review(revised), {}, archived), [revised]);
  assert.deepEqual(candidateDocuments(review(revised), { round: "FINAL" }, archived), []);
});

test("a link found in HTML cannot bypass the decision on that URL", () => {
  const run = { filters: { year: 2027 }, watchPages: { IS: [url] }, candidates: [doc], checks: [{ series: "IS", url, status: "checked", links: [{ url: paper }] }] };
  assert.equal(canArchive(run, review(doc), "IS", paper), true);
  assert.equal(canArchive(run, review(), "IS", paper), false);
  assert.equal(canArchive(run, review({ ...doc, evidence: "Changed" }), "IS", paper), false);
  for (const decision of ["needs-approval", "rejected", "deferred", "duplicate"]) {
    assert.equal(canArchive(run, review({ ...doc, decision }), "IS", paper), false);
  }
});

test("page discovery cannot authorize a different host, a different series or a failed page", () => {
  const other = "https://outside.example/answers.pdf";
  const page = { series: "IS", url, status: "checked", links: [{ url: paper }, { url: other }] };
  const run = { watchPages: { IS: [url], FG: [other] }, filters: {}, checks: [page] };
  assert.equal(canArchive(run, review(), "IS", paper), true);
  assert.equal(canArchive(run, review(), "IS", other), false);
  assert.equal(canArchive(run, review(), "FG", other), false);
  assert.equal(canArchive({ ...run, checks: [{ ...page, status: "manual" }] }, review(), "IS", paper), false);
  assert.equal(canArchive({ ...run, checks: [{ ...page, url: other }] }, review(), "IS", paper), false);
});
