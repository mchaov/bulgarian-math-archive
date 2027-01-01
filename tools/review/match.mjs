import { existsSync } from "node:fs";
import { isDeepStrictEqual as same } from "node:util";
import { check, safe, json } from "../discovery/session.mjs";
import { list } from "../publication/files.mjs";
import { checkAnswerAvailability } from "../validation/content.mjs";
import { positionKey } from "./findings.mjs";

// A repeat must never silently inherit a different answer after a correction.
function index(base, staged) {
  const appearances = new Map(), problems = new Map();
  const names = new Set(list(base, "compiled"));
  if (staged) for (const path of list(base, staged + "/compiled")) names.add(path);
  for (const path of names) {
    const file = "compiled/" + path;
    const replacement = staged && staged + "/" + file;
    const edition = json(base, replacement && existsSync(safe(base, replacement)) ? replacement : file);
    for (const problem of edition.problems) {
      check(!problems.has(problem.id), "Duplicate problem " + problem.id);
      problems.set(problem.id, problem);
    }
    for (const appearance of edition.appearances) {
      const key = positionKey(appearance);
      check(!appearances.has(key), "Duplicate paper position " + key);
      appearances.set(key, appearance);
    }
  }
  return { appearances, problems };
}

function effective(problem, appearance) {
  if (!appearance.presentation) return problem;
  const { id, title, type, topic, problemTypes, isWordProblem } = problem;
  return { id, title, type, topic, problemTypes, isWordProblem, ...appearance.presentation };
}

function matchRow(review, key, appearance, action) {
  const row = review.ready.get(key)?.row;
  const has = (role, url) => appearance.citations.some(c => c.roles.includes(role) && c.url === url);
  check(row?.action === action && row.id === appearance.problemId && row.answerBasis === appearance.answerBasis &&
    row.solutionBasis === appearance.solutionBasis && row.videoSolution === appearance.videoSolution &&
    has("question", row.questionUrl) &&
    (row.answerBasis === "best-effort" || has(row.answerBasis === "official-key" ? "key" : "solution", row.keyUrl)) &&
    (row.solutionBasis !== "official-solution" || has("solution", row.solutionUrl)), "Evidence mismatch " + key);
}

export function match(base, staged, review) {
  check(!review.counts.pending, "Finish or separate pending reviews");
  const previous = index(base), proposed = index(base, staged);
  for (const id of previous.problems.keys()) check(proposed.problems.has(id), "Cannot remove problem " + id);
  for (const [key, a] of previous.appearances) {
    const later = proposed.appearances.get(key);
    check(later?.problemId === a.problemId && a.primary === later.primary, "Changed paper identity " + key);
  }
  const touched = new Set();
  for (const [key, a] of proposed.appearances) {
    const old = previous.appearances.get(key);
    const problem = proposed.problems.get(a.problemId);
    check(problem, "Unknown problem ID " + a.problemId);
    const content = effective(problem, a);
    if (old && same(old, a) && same(effective(previous.problems.get(a.problemId), old), content)) continue;
    matchRow(review, key, a, old ? "correct" : a.primary ? "add" : "repeat");
    checkAnswerAvailability(a, content);
    touched.add(key);
  }
  check(touched.size === review.ready.size, "Unapplied verified positions");
  const bySeries = new Map();
  for (const p of review.papers) {
    if (!p.positions.some(row => ["verified", "published", "duplicate"].includes(row.status))) continue;
    const path = "sources/papers/" + p.series + ".json";
    if (!bySeries.has(p.series)) {
      const register = json(base, existsSync(safe(base, staged + "/" + path)) ? staged + "/" + path : path);
      bySeries.set(p.series, new Map(register.papers.map(x => [x.id, x])));
    }
    const paper = bySeries.get(p.series).get(p.paperId);
    check(paper && same(paper.collectionIds, p.collectionIds) && paper.dateLabel === p.period &&
      paper.roundCode === p.round && same(paper.positions.map(x => x.position), p.numbers),
      "Paper register mismatch " + p.paperId);
    for (const [i, row] of p.positions.entries()) {
      const current = paper.positions[i];
      const key = positionKey({ paperId: p.paperId, position: row.position });
      if (row.status === "verified") {
        const a = proposed.appearances.get(key);
        check(current.problemId === row.id && current.status === (a.primary ? "published" : "duplicate") &&
          current.question === row.question && (current.key ?? null) === (row.key ?? null), "Wrong locator " + key);
      } else {
        check(current.status === row.status && current.problemId === row.id, "Changed review outcome " + key);
      }
    }
  }
}
