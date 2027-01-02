import assert from 'node:assert/strict';
import {text} from '../discovery/session.mjs';
import {unique} from '../validation/content.mjs';
import {alias, key, memberName} from './bank.mjs';
import {aggregate, snapshot} from './facts.mjs';

export {liveBank} from './bank.mjs';
export {aggregate, compare, snapshot, validateFacts} from './facts.mjs';

const roles = ['questions', 'keys'];
const stored = status => ['archived', 'reused'].includes(status);
const strings = a => Array.isArray(a) && a.every(text) && new Set(a).size === a.length;

export function template(slice) {
  return {slice: slice.id, groups: slice.groups.map(g => ({
    group: g.group, questions: g.questions ? 'pending' : null, keys: g.keys ? 'pending' : null,
    questionsId: null, keysId: null, extraction: {}, additional: [],
    papers: g.paperId ? [{paperId: g.paperId, positions: g.positions?.slice() ?? null, figures: []}] : [],
    videoSolution: g.video ?? null, evidence: '', next: null,
  }))};
}

function original(db, series, url, id, parts) {
  const doc = db.docs.get(id);
  assert(doc && doc.sha256 === id && doc.series.includes(series), 'Missing original ' + id);
  assert(doc.urls.some(u => alias(u) === alias(url)), 'Missing source alias ' + url);
  db.bytes(doc, 'raw');
  if (/\.zip$/i.test(doc.path) || doc.members?.length) {
    assert(doc.members?.length, 'Missing ZIP inventory ' + id);
    const members = unique(doc.members, 'member', m => m.name);
    assert.deepEqual(parts.map(m => m.member).sort(), [...members.keys()].sort(), 'Account for each ZIP member once');
    for (const m of members.values()) assert(memberName(m.name) && m.size > 0 && /^[a-f0-9]{64}$/.test(m.sha256),
      'Unsafe or unverified ZIP member');
  } else assert(parts.length === 1 && !parts[0].member, 'Expected one extraction for a standalone source');
  return doc;
}

function matchPaper(db, slice, g, r, p, docs) {
  const id = p.paperId, {record, pending, rows, read} = db.paper(id);
  assert(slice.series && id.startsWith(slice.series + '-'), 'Unrelated paper ' + id);
  const mismatch = slice.year && record && record.year !== slice.year;
  if (mismatch) assert(text(p.editionEvidence), 'Explain the printed year mismatch ' + id);
  if (slice.targetRound) assert.equal(record?.roundCode ?? pending?.round, slice.targetRound, 'Wrong round ' + id);
  const maps = role => r.extraction[role]?.some(part => part.papers.includes(id));
  for (const [parts, doc] of docs) {
    if (!parts.some(part => part.papers.includes(id))) continue;
    const urls = [pending?.url, ...[...rows.values()].flatMap(x => [x.questionUrl, x.keyUrl])];
    assert(record?.documentIds?.includes(doc.id) || urls.some(u => u && doc.urls.some(v => alias(u) === alias(v))),
      'Link the source to the registered paper or research record ' + id);
  }
  if (g.paperId) {
    assert(g.positions?.every(n => rows.has(n)) ?? true, 'Lost frozen ledger position ' + id);
    for (const [n, problem] of Object.entries(g.published ?? {})) {
      assert.equal(rows.get(n)?.problemId, problem, 'Changed stable ID ' + id + ' ' + n);
    }
  }
  assert(strings(p.figures) && p.figures.every(n => p.positions?.includes(n)), 'List illustrated positions');
  if (rows.size) {
    assert(strings(p.positions), 'Expected unique printed positions');
    assert.deepEqual(p.positions.toSorted(), [...rows.keys()].sort(), 'Printed positions disagree with register and research ' + id);
  } else assert(p.positions === null && text(r.next), 'Unknown numbering requires null positions and follow-up');
  return (p.positions ?? [null]).map(n => {
    const row = read(n);
    if (!row.problemId) {
      assert(text(r.next), 'Outstanding position requires a next action ' + id);
      return {...row, next: row.next ?? r.next};
    }
    if (p.figures.includes(n)) assert(row.assets.length, 'Missing required illustration ' + id);
    // A key for a different edition does not assign that edition the listed question video.
    const otherKey = mismatch && maps('keys') && !maps('questions') &&
      r.extraction.questions?.some(x => x.papers.length);
    if (g.video && !otherKey) assert.equal(row.video, g.video, 'Preserve the exact video URL ' + id);
    return row;
  });
}

function extraction(parts, mapped, next) {
  assert(Array.isArray(parts) && parts.some(p => p.method !== 'attachment'), 'Missing extraction or only attachments');
  for (const part of parts) {
    assert(text(part.locator) && strings(part.papers), 'Supply a locator and mapped paper IDs');
    if (['blocked', 'attachment'].includes(part.method)) {
      assert(!part.papers.length && text(part.reason), 'Explain the extraction blocker or attachment role');
      assert(part.method === 'blocked' ? text(next) : text(part.member), 'Blocked files need follow-up. Attachments need a ZIP member.');
    } else {
      assert(['text', 'ocr', 'mixed', 'manual'].includes(part.method), 'Identify the extraction method');
      assert(part.papers.length || text(next), 'Unmatched material needs follow-up');
      for (const id of part.papers) mapped.add(id);
    }
  }
}

export function auditSlice(db, slice, receipt, archives = new Map()) {
  assert.equal(receipt.slice, slice.id, 'Wrong step receipt');
  assert.deepEqual(receipt.groups.map(x => x.group), slice.groups.map(x => x.group), 'Expected all groups in source order');
  return receipt.groups.map((r, i) => {
    const g = slice.groups[i], docs = new Map(), resources = [], mapped = new Set();
    assert(text(r.evidence) && (r.next === null || text(r.next)), 'Supply evidence and any next action');
    assert.equal(r.videoSolution, g.video ?? null, 'Keep the supplied video URL');
    if (g.paperId) mapped.add(g.paperId);
    for (const role of roles) {
      const url = g[role], status = r[role], id = r[role + 'Id'];
      if (!stored(status)) assert(id == null, 'Unstored material cannot claim an inventory ID');
      if (!url) {
        assert.equal(status, null, 'Unexpected source');
        continue;
      }
      if (stored(status)) {
        assert(slice.series && (!slice.ref || slice.targetRound), 'Defer material with unresolved mapping');
        extraction(r.extraction[role], mapped, r.next);
        docs.set(r.extraction[role], original(db, slice.series, url, id, r.extraction[role]));
        if (status === 'archived') assert.equal(archives.get(url), id, 'Missing verified download receipt for ' + url);
      } else if (status === 'excluded') {
        assert(['participant-data', 'non-mathematical', 'out-of-scope'].includes(r[role + 'Exclusion']),
          'Give an explicit exclusion reason');
      } else assert(['inaccessible', 'deferred'].includes(status) && text(r.next), 'Record a disposition and next action');
      resources.push({role, url, status, documentId: id ?? null, exclusion: r[role + 'Exclusion']});
    }
    assert.deepEqual(Object.keys(r.extraction).sort(), roles.filter(k => stored(r[k])).sort(), 'Unexpected extraction');
    // A ledger review can find new materials beyond the links known at planning time.
    for (const {url, parts} of r.additional ?? []) {
      assert(slice.series && (!slice.ref || slice.targetRound), 'Defer material with unresolved mapping');
      const id = archives.get(url);
      assert(id && !resources.some(x => x.url === url), 'Expected a separate published download');
      extraction(parts, mapped, r.next);
      docs.set(parts, original(db, slice.series, url, id, parts));
      resources.push({role: 'additional', url, documentId: id, status: 'archived'});
    }
    if (g.paperId) assert.equal(mapped.size, 1, 'Only the assigned ledger paper may be reviewed');
    assert.deepEqual(r.papers.map(p => p.paperId).sort(), [...mapped].sort(), 'Account for every mapped paper exactly once');
    if (!mapped.size && (!resources.length || resources.some(x => x.status !== 'excluded'))) {
      assert(text(r.next), 'Unresolved mapping needs follow-up');
    }
    const positions = r.papers.flatMap(p => matchPaper(db, slice, g, r, p, docs));
    const originals = db.papers.get(g.paperId)?.documentIds ?? [];
    for (const id of g.documentIds ?? []) assert(originals.includes(id), 'Lost ledger original ' + id);
    for (const id of originals) {
      const doc = db.docs.get(id);
      assert(doc && doc.sha256 === id, 'Unknown ledger original ' + id);
      db.bytes(doc, 'raw');
    }
    return {slice: slice.id, group: g.group, resources, originals, positions, evidence: r.evidence, next: r.next};
  });
}

export function summarize(groups, actions = new Map(), archives = new Map()) {
  const resources = groups.flatMap(g => g.resources);
  const archived = new Map(resources.filter(r => r.status === 'archived').map(r => [r.url, r.documentId]));
  for (const [url, id] of archives) assert.equal(archived.get(url), id, 'Unaccounted published download ' + url);
  const open = groups.filter(g => g.next).map(g => ({slice:g.slice, group:g.group, reason:g.evidence, next:g.next}));
  const counts = {
    groups: groups.length, links: resources.length, archived: 0, reused: 0, inaccessible: 0, deferred: 0, excluded: 0,
    ...aggregate([snapshot(groups)]), newProblems: 0, newRepeats: 0, enriched: 0, unchanged: 0, openGroups: open.length,
  };
  for (const r of resources) counts[r.status]++;
  const seen = new Map();
  for (const row of groups.flatMap(g => g.positions)) {
    const ref = key(row.paperId, row.position);
    if (seen.has(ref)) continue;
    seen.set(ref, row);
    if (!row.problemId) continue;
    const action = actions.get(ref)?.action;
    counts[{add: 'newProblems', repeat: 'newRepeats', correct: 'enriched'}[action] ?? 'unchanged']++;
  }
  for (const [ref, item] of actions) {
    const row = seen.get(ref);
    assert(row?.problemId && row.problemId === item.id, 'Applied position missing from reconciliation ' + ref);
    assert(item.action === 'correct' || item.action === (row.primary ? 'add' : 'repeat'), 'Wrong publication action ' + ref);
  }
  return {counts, open, positions: [...seen.values()]};
}
