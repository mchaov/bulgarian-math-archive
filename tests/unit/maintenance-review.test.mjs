import { test } from "node:test";
import assert from "node:assert/strict";
import { review } from "../../tools/review/findings.mjs";

const url = "https://example.org/paper.pdf#page=1";
const row = { position: "1", status: "verified", action: "add", id: "IS-2027-1-01", question: "с. 1", questionUrl: url,
  key: "с. 1", keyUrl: url, answerBasis: "official-key", solutionBasis: "best-effort", reason: "Only a key.",
  duplicateCheck: "Compared with archive", visuallyChecked: true };
const sources = [
  { id: "IS", rounds: ["MAIN"], collectionIds: [1, 2] },
  { id: "BMO", rounds: ["FINAL", "SELECTION"], collectionIds: [13] },
  { id: "IMO", rounds: ["FINAL", "SELECTION"], collectionIds: [14] },
  { id: "NEW", rounds: ["MAIN"], collectionIds: [74] },
];
const paper = { paperId: "IS-2027-MAIN-1", series: "IS", collectionIds: [1], round: "MAIN", period: "04.12.2027", url,
  status: "reviewed", numbers: ["1"], positions: [row] };
const run = { id: "2027-12-05-01", started: "2027-12-05", filters: {}, checks: [], archives: [], events: [], notes: [] };
const check = (...papers) => review({ ...run, papers }, sources);
const withRow = change => check({ ...paper, positions: [{ ...row, ...change }] });

test("collection membership uses the competition catalog rather than a numeric grade range", () => {
  for (const { id, rounds, collectionIds } of sources) {
    const current = { ...paper, series: id, paperId: id + "-2027-" + rounds[0], round: rounds[0], collectionIds };
    assert.equal(check(current).counts.verified, 1);
    assert.throws(() => check({ ...current, collectionIds: [id === "BMO" ? 14 : 13] }));
    assert.throws(() => check({ ...current, round: "UNKNOWN" }));
  }
});

test("incomplete evidence rejects publication and unconfirmed numbering cannot be inferred", () => {
  assert.throws(() => check(paper, paper));
  assert.throws(() => check({ ...paper, numbers: ["1", "2"] }));
  assert.throws(() => withRow({ status: "pending", next: "Verify" }));
  assert.throws(() => check({ ...paper, numbers: null, positions: [], status: "incomplete" }));
  assert.equal(check({ ...paper, numbers: null, positions: [], status: "incomplete", reason: "No paper", next: "Check" }).counts.unknown, 1);
  assert.equal(withRow({ status: "ambiguous", next: "Seek correction" }).counts.gaps, 1);
});

test("independent answers need a documented search and official solutions a locator", () => {
  assert.equal(withRow({ answerBasis: "best-effort", keyUrl: null, checkedUrls: [url],
    missingEvidence: "No official answer" }).counts.verified, 1);
  assert.equal(withRow({ answerBasis: "official-solution", solutionBasis: "official-solution", solutionUrl: url }).counts.verified, 1);
  assert.equal(withRow({ solutionBasis: "unavailable" }).counts.verified, 1);
  for (const patch of [{ keyUrl: "" }, { visuallyChecked: false }, { duplicateCheck: "" }, { position: "1а" },
    { action: "correct" }, { answerBasis: "best-effort" }, { solutionBasis: "official-solution" },
    { answerBasis: "official-solution", solutionBasis: "unavailable" }]) assert.throws(() => withRow(patch));
});

test("an unanswered question needs a documented search and no grading claim", () => {
  const missing = { answerBasis: "best-effort", solutionBasis: "unavailable", key: null, keyUrl: null,
    checkedUrls: [url], missingEvidence: "No official answer", reason: "Independent answer unconfirmed" };
  assert.equal(withRow(missing).counts.verified, 1);
  for (const patch of [{ missingEvidence: " " }, { checkedUrls: [] }, { checkedUrls: url },
    { checkedUrls: [""] }, { reason: "" }, { key: "с. 1" }, { keyUrl: url }, { solutionUrl: url },
    { questionUrl: "" }, { visuallyChecked: false }]) assert.throws(() => withRow({ ...missing, ...patch }));
});
