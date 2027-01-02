import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {sha} from '../../tools/archive-data.mjs';
import {bank, key} from '../../tools/tasks/bank.mjs';
import {aggregate, auditSlice, compare, snapshot, summarize, template, validateFacts} from '../../tools/tasks/receipts.mjs';

const url = 'https://example.org/shared.zip';
const video = 'https://youtu.be/0123456789a?list=abc&t=90';
const paperId = 'EX-2024-MAIN-5';
const problemId = 'OTHER-2018-DAY-1';
const member = name => ({name, size: 1, sha256: sha(name)});

function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), 'task-archive-'));
  t.after(() => rmSync(base, {recursive: true, force: true}));
  const save = (path, body) => {
    mkdirSync(join(base, path.split('/')[0]), {recursive:true});
    writeFileSync(join(base, path), body);
    return {path, size:body.length, sha256:sha(body)};
  };
  const doc = {...save('raw/shared.zip', 'sample'), id:sha('sample'), series:['EX'], urls:[url],
    members:[member('sheet.pdf'), member('credits.pdf')]};
  const image = Buffer.alloc(24);
  image.write('89504e470d0a1a0a', 'hex');
  image.writeUInt32BE(8, 16);
  image.writeUInt32BE(6, 20);
  const asset = {...save('assets/diagram.png', image), id:'diagram.png', width:8, height:6, usage:'published'};
  const problem = {id:problemId, type:'area', topic:'Площ', problemTypes:['count'], isWordProblem:false,
    statement:'Колко квадрата има?', answer:'2', responseType:'written',
    images:[{assetId:asset.id, width:8, height:6, role:'question'}]};
  const a = {paperId, position:'2а', problemId, primary:false, videoSolution:video, answerBasis:'official-key',
    solutionBasis:'unavailable', citations:[{url, documentId:doc.id, member:'sheet.pdf', roles:['question','key'], label:'p.1'}]};
  const paper = {id:paperId, year:2024, roundCode:'MAIN', documentIds:[doc.id],
    positions:[{position:a.position, problemId, status:'duplicate'}]};
  const tracking = {queue:{}, closedAliases:{}};
  const data = {registers:[{papers:[paper]}], tracking,
    editions:[{competitionId:'OTHER', year:2018, problems:[problem], appearances:[]},
      {competitionId:'EX', year:2024, problems:[], appearances:[a]}],
    documents:{documents:[doc]}, assets:{assets:[asset]},
    classifications:{skills:[{id:'area'}],types:[{id:'count'}]}, responseTypes:{responses:[{id:'written'}]}};
  const group = {group:'5', questions:url, keys:null, video};
  const slice = {id:'S001', year:2024, series:'EX', targetRound:'MAIN', groups:[group]};
  const receipt = template(slice), r = receipt.groups[0];
  const parts = [{method:'mixed', locator:'p.1', member:'sheet.pdf', papers:[paperId]},
    {method:'attachment', locator:'front', member:'credits.pdf', papers:[], reason:'credits'}];
  Object.assign(r, {questions:'reused', questionsId:doc.id, extraction:{questions:parts},
    papers:[{paperId, positions:[a.position], figures:[a.position]}], evidence:'Compared the printed diagram.'});
  const db = () => bank(data, {base});
  const audit = archives => auditSlice(db(), slice, receipt, archives);
  return {db, audit, slice, group, paper, receipt, r, a, problem, tracking, doc, save, parts, data};
}

test('reconcile shared ZIPs, illustrated repeats and exact video links without fetching anything', t => {
  const {audit, a, problem, save, doc, r} = fixture(t);
  const groups = [...audit(), ...audit()];
  const actions = new Map([[key(paperId, a.position), {action:'repeat', id:problemId}]]);
  const {counts} = summarize(groups, actions);
  assert.equal(counts.newRepeats, 1);
  assert.equal(counts.uniqueOriginals, 1);
  assert.equal(counts.images, 1);
  assert.equal(counts.distinctVideos, 1);
  assert.equal(counts.distinctProblems, 1);
  validateFacts(snapshot(groups), counts);
  assert.throws(() => validateFacts(snapshot(groups), {...counts, compiled:2}), /compiled/);
  actions.set(key(paperId,'9'), {action:'add', id:'missing'});
  assert.throws(() => summarize(groups, actions), /missing from reconciliation/);
  a.videoSolution = video.split('?')[0];
  assert.throws(() => audit(), /exact video/);
  a.videoSolution = video;
  a.answerBasis = 'best-effort';
  assert.throws(() => audit(), /Key evidence/);
  a.answerBasis = 'official-key';
  problem.images = [];
  assert.throws(() => audit(), /Missing required illustration/);
  r.papers[0].figures = [];
  doc.urls = ['https://example.org/different.zip'];
  assert.throws(() => audit(), /alias/);
  doc.urls.push(url);
  save(doc.path, 'corrupted');
  assert.throws(() => audit(), /Damaged archive file/);
});

test('each ZIP member needs extraction evidence and archived links must match publications', t => {
  const {r, audit, doc, parts} = fixture(t);
  r.questions = 'archived';
  assert.throws(() => audit(), /receipt/);
  const archives = new Map([[url,doc.id]]);
  const groups = audit(archives);
  summarize(groups, new Map(), archives);
  const another = new Map([['https://example.org/other.pdf', 'unrelated']]);
  assert.throws(() => summarize(groups, new Map(), another), /Unaccounted/);
  r.extraction.questions = [parts[0]];
  assert.throws(() => audit(archives), /ZIP member/);
  r.extraction.questions = [parts[0],parts[0]];
  assert.throws(() => audit(archives), /ZIP member/);
  parts[0].locator = '';
  assert.throws(() => audit(archives), /locator/);
});

test('ledger keeps frozen IDs, positions, publications and new research gaps', t => {
  const {db, slice, a, tracking, doc, parts, paper} = fixture(t);
  const g = {group:paperId, paperId, positions:[a.position, '2б'], published:{[a.position]:problemId}, documentIds:[doc.id]};
  slice.groups = [g];
  const receipt = template(slice), r = receipt.groups[0];
  const archives = new Map([[url,doc.id]]);
  const audit = () => auditSlice(db(), slice, receipt, archives);
  r.evidence = 'Checked the official sheet';
  r.additional = [{url, parts}];
  assert.throws(audit, /Lost frozen ledger/);
  tracking.queue[paperId] = {positions:[{position:'2б', reason:'Blurred page', next:'Find a scan'}]};
  assert.throws(audit, /next action/);
  r.next = 'Find a scan';
  const groups = audit();
  const facts = snapshot(groups);
  const {counts} = summarize(groups, new Map(), archives);
  assert.equal(counts.uniqueOriginals, 1);
  assert.equal(counts.unresolvedPositions, 1);
  assert.deepEqual(facts.pending, ['S001']);
  assert.throws(() => validateFacts({...facts,pending:[]}), /research follow-up/);
  assert.throws(() => validateFacts({...facts,positions:[...facts.positions,...facts.positions]}), /Duplicate/);
  r.papers[0].positions = [a.position];
  assert.throws(audit, /Printed positions/);
  g.published[a.position] = 'not-the-same-problem';
  assert.throws(audit, /Changed stable ID/);
  g.published[a.position] = problemId;
  paper.positions = [];
  assert.throws(audit, /Lost frozen ledger/);
});

test('historical snapshots distinguish lost records, changed answers, and resolved numbering on a fresh machine', t => {
  const {audit, db, problem, slice, paper, data} = fixture(t);
  const facts = JSON.parse(JSON.stringify(snapshot(audit())));
  assert(!JSON.stringify(facts).includes('https://'));
  const current = compare(db(), facts);
  assert.deepEqual(aggregate([facts,current.live]), aggregate([facts]));
  assert.deepEqual(current.changed, []);
  problem.answer = '3';
  assert.equal(compare(db(), facts).changed.length, 1);
  const rows = paper.positions;
  paper.positions = [];
  paper.note = 'Only the answer page has been found';
  slice.groups = [{group:paperId, paperId, positions:null}];
  const receipt = template(slice);
  receipt.groups[0].evidence = paper.note;
  receipt.groups[0].next = 'Locate paper';
  const unknown = snapshot(auditSlice(db(), slice, receipt));
  assert.equal(aggregate([unknown]).unnumbered, 1);
  paper.positions = rows;
  const now = compare(db(), unknown);
  assert.equal(now.resolved.length, 1);
  assert.equal(aggregate([now.live]).compiled, 1);
  data.editions[1].appearances = [];
  assert.equal(compare(db(), facts).lost.length, 1);
});

test('blocked, excluded or deferred materials cannot masquerade as compiled work', t => {
  const {audit, slice, r, parts} = fixture(t);
  r.papers = [];
  Object.assign(parts[0], {method:'blocked', papers:[], reason:'Illegible'});
  assert.throws(() => audit(), /follow-up/);
  r.next = 'Request a clean copy';
  const {counts} = summarize(audit());
  assert.equal(counts.openGroups, 1);
  assert.equal(counts.compiled, 0);
  slice.ref = '/edition';
  slice.targetRound = null;
  assert.throws(() => audit(), /unresolved mapping/);
  Object.assign(r, {questions:'deferred', questionsId:null, extraction:{}});
  assert.equal(summarize(audit()).counts.deferred, 1);
  r.questions = 'excluded';
  assert.throws(() => audit(), /exclusion reason/);
  Object.assign(r, {questionsExclusion:'participant-data', next:null});
  assert.equal(summarize(audit()).counts.excluded, 1);
});

test('a later source recovery updates live counts without replacing historical decisions', t => {
  const {audit, db, doc, r} = fixture(t);
  Object.assign(r, {questions:'inaccessible', questionsId:null, papers:[], extraction:{}, next:'Retry the listing'});
  const historical = snapshot(audit());
  const original = JSON.stringify(historical);
  doc.urls = [];
  assert.equal(compare(db(), historical).open.length, 1);
  doc.urls.push(url);
  const {resolved, live} = compare(db(), historical);
  assert.equal(resolved.length, 1);
  assert.equal(aggregate([live]).uniqueOriginals, 1);
  assert.equal(aggregate([live]).compiled, 0);
  assert.equal(aggregate([historical]).uniqueOriginals, 0);
  assert.equal(JSON.stringify(historical), original);
});
