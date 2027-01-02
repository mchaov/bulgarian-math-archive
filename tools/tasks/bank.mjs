import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {archive, sha, view} from '../archive-data.mjs';
import {sourceURL} from '../archive/http.mjs';
import {safe, text} from '../discovery/session.mjs';
import {evidence, presentation, unique} from '../validation/content.mjs';

export const key = (paperId, position) => JSON.stringify([paperId, position]);
export const alias = url => url.split('#')[0];
export const memberName = name => text(name) && !/(^\/|\\|(^|\/)\.\.(\/|$)|:)/.test(name);
const digest = value => sha(JSON.stringify(value));
const locator = url => decodeURIComponent(sourceURL(url).replace(/^https?:\/\//i, ''));

// A repeat may refer to a problem owned by an entirely different competition.
export function bank(data, fs) {
  const appearances = new Map(), checked = new Set();
  for (const edition of data.editions) for (const a of edition.appearances) {
    const ref = key(a.paperId, a.position);
    assert(!appearances.has(ref), 'Duplicate appearance ' + ref);
    appearances.set(ref, {edition, a});
  }
  function bytes(item, root) {
    assert(item?.path.startsWith(root + '/'), 'Unexpected archive path');
    const stamp = digest([item.path, item.size, item.sha256, item.width, item.height]);
    if (checked.has(stamp)) return;
    const body = readFileSync(safe(fs.base, item.path));
    assert(body.length === item.size && sha(body) === item.sha256, 'Damaged archive file ' + item.path);
    if (root === 'assets') assert(body.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
      body.readUInt32BE(16) === item.width && body.readUInt32BE(20) === item.height, 'Incorrect PNG ' + item.path);
    checked.add(stamp);
  }
  const db = {
    appearances, bytes, tracking: data.tracking,
    problems: unique(data.editions.flatMap(e => e.problems), 'problem'),
    papers: unique(data.registers.flatMap(r => r.papers), 'paper'),
    docs: unique(data.documents.documents, 'document'), assets: unique(data.assets.assets, 'image'),
    skills: unique(data.classifications.skills, 'skill'), methods: unique(data.classifications.types, 'method'),
    responses: unique(data.responseTypes.responses, 'response'),
    paper: id => paper(db, id),
  };
  return db;
}

export function liveBank(base) {
  const fs = view(undefined, base);
  return bank(archive(fs), fs);
}

function checkCitations(db, a, record) {
  for (const c of a.citations) {
    const ids = c.documentIds ?? (c.documentId ? [c.documentId] : []);
    assert(text(c.label) && (!c.member || ids.length), 'Missing citation locator or original');
    for (const id of ids) {
      const doc = db.docs.get(id);
      assert(doc && doc.sha256 === id && record.documentIds?.includes(id) &&
        doc.urls.some(u => locator(u) === locator(c.url)), 'Missing cited original ' + id);
      db.bytes(doc, 'raw');
      if (c.member) {
        // Some earlier acquisitions kept the extracted file as the original.
        const extracted = !doc.members && !/\.zip$/i.test(doc.path) && /\.zip$/i.test(alias(c.url)) &&
          doc.originalNames?.includes(c.member);
        assert(memberName(c.member) && (extracted || doc.members?.some(m => m.name === c.member)), 'Unknown cited member');
      }
    }
  }
}

function compiled(db, record, row) {
  const ref = key(record.id, row.position);
  const {edition, a} = db.appearances.get(ref) ?? {};
  assert(a && record.id.startsWith(edition.competitionId + '-') && edition.year === record.year,
    'Missing or misplaced compiled appearance ' + ref);
  const problem = db.problems.get(a.problemId);
  assert(problem && a.problemId === row.problemId && row.status === (a.primary ? 'published' : 'duplicate'),
    'Wrong stable ID or repeat status ' + ref);
  const content = a.presentation ?? problem;
  assert(db.skills.has(problem.type) && text(problem.topic) && typeof problem.isWordProblem === 'boolean' &&
    problem.problemTypes?.length && problem.problemTypes.every(k => db.methods.has(k)) &&
    db.responses.has(content.responseType), 'Missing or invalid classification ' + ref);
  assert(text(content.statement) && text(content.answer), 'Incomplete compiled problem ' + ref);
  evidence(a, content);
  checkCitations(db, a, record);
  const images = new Set();
  presentation(content, db.assets, images);
  const assets = [...images].map(id => db.assets.get(id));
  for (const asset of assets) db.bytes(asset, 'assets');
  return {paperId: record.id, position: row.position, problemId: a.problemId, primary: a.primary,
    assets: [...images], imageHashes: assets.map(x => x.sha256), video: a.videoSolution ?? null,
    compiled: 'compiled/' + edition.competitionId + '/' + edition.year + '.json',
    fingerprint: digest([record.year, record.roundCode, record.date, record.period, record.documentIds, row, a, problem, assets])};
}

// Merge the register with still-open research before comparing independently transcribed numbers.
function paper(db, id) {
  const record = db.papers.get(id), pending = db.tracking.queue[id];
  assert(!db.tracking.closedAliases[id] && (record || pending), 'Unknown or closed paper ' + id);
  const rows = unique(record?.positions ?? [], 'position', x => x.position);
  for (const row of pending?.positions ?? []) {
    assert(!rows.get(row.position)?.problemId, 'Published position still in research ' + id);
    rows.set(row.position, {...rows.get(row.position), ...row});
  }
  function read(position) {
    const row = rows.get(position);
    if (row?.problemId) return compiled(db, record, row);
    assert(!db.appearances.has(key(id, position)), 'Unregistered appearance ' + id);
    const reason = row ? row.reason : pending?.reason ?? record?.note;
    assert(text(reason) && (row ? text(row.next) : position === null && !rows.size),
      'Missing research gap or next action ' + id);
    return {paperId: id, position, reason, next: row?.next ?? pending?.next,
      fingerprint: digest([row, reason, record?.documentIds, pending?.url])};
  }
  return {record, pending, rows, read};
}
