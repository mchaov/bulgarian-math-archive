import assert from 'node:assert/strict';
import {sha} from '../archive-data.mjs';
import {text} from '../discovery/session.mjs';
import {unique} from '../validation/content.mjs';
import {alias, key} from './bank.mjs';

// Keep public IDs and digests only. Original URLs, transcriptions and evidence stay in the archive and local receipts.
const source = url => sha(alias(url));
const ref = row => key(row[0], row[1]);
const fact = row => [row.paperId, row.position, row.problemId ?? null, row.fingerprint,
  ...(row.problemId ? [row.primary, row.imageHashes, row.video ? sha(row.video) : null] : [])];

export function snapshot(groups) {
  const documents = new Map(), originals = new Set(), positions = new Map(), pending = new Set();
  for (const group of groups) {
    if (group.next) pending.add(group.slice);
    for (const id of group.originals ?? []) originals.add(id);
    for (const {url, documentId, status} of group.resources) {
      if (status === 'excluded') continue;
      const link = source(url);
      if (documents.has(link)) assert.equal(documents.get(link), documentId, 'Conflicting source decisions');
      documents.set(link, documentId);
    }
    for (const position of group.positions) {
      const row = fact(position), id = ref(row);
      if (positions.has(id)) assert.deepEqual(positions.get(id), row, 'Conflicting evidence for ' + id);
      positions.set(id, row);
    }
  }
  return {documents: [...documents, ...[...originals].map(id => [null, id])],
    positions: [...positions.values()], pending: [...pending]};
}

export function validateFacts(facts, counts) {
  const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  assert.deepEqual(Object.keys(facts).sort(), ['documents', 'pending', 'positions'], 'Unexpected archive facts');
  const {documents, positions, pending} = facts;
  assert(Array.isArray(documents) && Array.isArray(positions) && Array.isArray(pending), 'Invalid archive facts');
  for (const d of documents) assert(Array.isArray(d) && d.length === 2 &&
    (d[0] === null ? hash(d[1]) : hash(d[0]) && (d[1] === null ? pending.length : hash(d[1]))), 'Invalid source evidence');
  for (const p of positions) {
    assert(Array.isArray(p) && text(p[0]) && /^[A-Z]+-\d{4}-[A-Z0-9-]+$/.test(p[0]) &&
      (p[1] === null || text(p[1])) && hash(p[3]), 'Invalid paper evidence');
    if (p[2] === null) assert(p.length === 4 && pending.length, 'Missing research follow-up');
    else assert(p.length === 7 && p[1] && text(p[2]) && typeof p[4] === 'boolean' &&
      Array.isArray(p[5]) && p[5].every(hash) && (p[6] === null || hash(p[6])), 'Invalid compiled evidence');
  }
  assert(pending.every(s => text(s) && /^S\d{3,}$/.test(s)), 'Invalid step ID');
  unique(documents, 'source', d => d[0] ?? 'doc:' + d[1]);
  unique(positions, 'position', ref);
  unique(pending, 'follow-up step', s => s);
  if (counts) {
    for (const [k,v] of Object.entries(aggregate([facts]))) assert.equal(counts[k], v, 'Incorrect count for ' + k);
    assert.equal(counts.compiled, counts.newProblems + counts.newRepeats + counts.enriched + counts.unchanged);
    assert.equal(counts.links, counts.archived + counts.reused + counts.excluded + counts.deferred + counts.inaccessible);
    assert(counts.groups >= counts.openGroups && counts.openGroups >= pending.length);
  }
}

// Count a shared booklet, repeated problem or image alias once. The last observation wins across tasks.
export function aggregate(all) {
  const docs = new Set(), positions = new Map(), papers = new Set(), problems = new Set();
  const images = new Set(), videos = new Set();
  for (const facts of all) {
    for (const [,id] of facts.documents) if (id) docs.add(id);
    for (const row of facts.positions) positions.set(ref(row), row);
  }
  let compiled = 0, repeatAppearances = 0, videoAssociations = 0;
  for (const [paperId, position, problem, , primary, assets, video] of positions.values()) {
    papers.add(paperId);
    if (position !== null) positions.delete(key(paperId, null));
    if (!problem) continue;
    compiled++;
    problems.add(problem);
    if (!primary) repeatAppearances++;
    for (const hash of assets) images.add(hash);
    if (video) {
      videoAssociations++;
      videos.add(video);
    }
  }
  const unnumbered = [...papers].filter(id => positions.has(key(id, null))).length;
  const discovered = positions.size - unnumbered;
  return {uniqueOriginals: docs.size, papers: papers.size, unnumbered, discovered, compiled,
    distinctProblems: problems.size, repeatAppearances, images: images.size, videoAssociations,
    distinctVideos: videos.size, unresolvedPositions: discovered - compiled};
}

function documentsBySource(db) {
  const links = new Map();
  for (const doc of db.docs.values()) for (const url of doc.urls) {
    const link = source(url);
    if (!links.has(link)) links.set(link, new Set());
    links.get(link).add(doc.id);
  }
  return links;
}

export function compare(db, facts) {
  validateFacts(facts);
  const lost = [], changed = [], resolved = [], open = [];
  const live = {documents: [], positions: [], pending: []};
  db.links ??= documentsBySource(db);
  for (const [link, id] of facts.documents) {
    const candidates = link ? db.links.get(link) : db.docs.has(id) ? new Set([id]) : null;
    const now = candidates?.has(id) ? id : candidates?.size === 1 ? [...candidates][0] : null;
    if (!now) {
      (id ? lost : open).push({link, id});
      continue;
    }
    try {
      const doc = db.docs.get(now);
      assert.equal(doc.sha256, now);
      db.bytes(doc, 'raw');
      live.documents.push([link, now]);
      if (id !== now) (id ? changed : resolved).push({link, id, now});
    } catch (error) {
      lost.push({link, id, reason: error.message});
    }
  }

  for (const [paperId, old] of Map.groupBy(facts.positions, row => row[0])) {
    let paper;
    try {
      paper = db.paper(paperId);
    } catch (error) {
      lost.push({paperId, reason: error.message});
      continue;
    }
    const before = new Map(old.map(row => [row[1], row]));
    for (const position of before.keys()) {
      if (position === null && paper.rows.size) resolved.push({paperId, position});
      if (position !== null && !paper.rows.has(position)) lost.push({paperId, position});
    }
    for (const position of paper.rows.size ? paper.rows.keys() : [null]) {
      const prior = before.get(position), label = {paperId, position};
      try {
        const now = fact(paper.read(position));
        live.positions.push(now);
        if (!now[2]) open.push(label);
        if (!prior) {
          if (!before.has(null)) changed.push(label);
        } else if (prior[2] && !now[2]) lost.push(label);
        else if (!prior[2] && now[2]) resolved.push(label);
        else if (prior[3] !== now[3]) changed.push(label);
      } catch (error) {
        lost.push({...label, reason: error.message});
      }
    }
  }
  return {lost, changed, resolved, open, live};
}
