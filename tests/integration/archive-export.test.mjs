import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { archive, view, counts, sha } from '../../tools/archive-data.mjs';
import { bundle } from '../../tools/export/bundle.mjs';
import { reports } from '../../tools/reporting/reports.mjs';
import { mutable } from '../../tools/publication/files.mjs';
import { verifyFiles } from '../../tools/validation/verify.mjs';
import { schemas } from '../../tools/validation/schema.mjs';

const fs = view();
const validate = schemas(fs);

test('combined data has a reproducible digest and no dependencies on an edition path', () => {
  const full = archive(fs,validate);
  const edition = full.editions.find(ed => ed.competitionId === 'IS' && ed.year === 2018);
  const videoSolution = 'https://www.youtube.com/watch?v=AbC_dEf-123&list=PLabc&index=3&t=186s';
  edition.appearances[0] = {...edition.appearances[0], videoSolution};
  const input = {
    ...full, editions:[edition], registers:full.registers.filter(r => r.competitionId === 'IS'),
    assets:{version:1,assets:[]}, documents:{version:1,documents:[]},
  };
  const make = () => bundle({data:input,totals:counts(input)});
  const first = make();
  validate('export',first);
  assert.equal(first.editions[0].appearances[0].videoSolution,videoSolution);
  const {sha256, ...payload} = first;
  assert.equal(sha(JSON.stringify(payload)),sha256);
  assert.equal(make().sha256,sha256);
  assert.equal(JSON.stringify(payload).includes('"$schema"'),false);
  assert.equal(payload.counts.appearances,edition.appearances.length);
  assert.equal(payload.counts.problems,edition.problems.length);
  assert.ok(edition.$schema);
  const summary = reports(full);
  assert.ok(summary.COVERAGE.some(line => line.includes('competitions/IS.md')));
  assert.ok(summary.OUTSTANDING.some(line => line.includes('tracking.json')));
  assert.ok(summary.LEDGER.some(line => line.includes('events.json')));
  assert.ok(mutable('research/LEDGER.md'));
  assert.ok(summary.LEDGER.some(line => line.includes('(MISSING.md)')));
  assert.ok(mutable('research/MISSING.md'));
  assert.ok(mutable('research/MISSING.html'));
  assert.ok(!mutable('research/other.html'));
});

test('video solutions accept only direct public YouTube links on individual appearances', () => {
  const edition = fs.load('compiled/IS/2018.json');
  const appearance = edition.appearances[0];
  const withVideo = videoSolution => validate('appearance', {...appearance, videoSolution});
  const watch = 'https://www.youtube.com/watch?v=AbC_dEf-123';
  withVideo(watch);
  withVideo('https://youtu.be/AbC_dEf-123?t=1m23s');
  assert.throws(() => validate('problem', {...edition.problems[0],videoSolution:watch}));
  for (const url of [null, '', 'http://youtu.be/AbC_dEf-123', 'https://youtu.be/short',
    'https://www.youtube.com/playlist?list=PLabc', 'https://example.org/video',
    'https://www.youtube.com.evil.example/watch?v=AbC_dEf-123', watch + '&token=private',
    watch + '&v=XXXXXXXXXXX', 'https://user@youtu.be/AbC_dEf-123']) {
    assert.throws(() => withVideo(url), /videoSolution/);
  }
});

test('the contribution ledger counts active papers once and preserves separate subparts', () => {
  const data = archive(fs);
  const active = data.competitions.competitions.find(c => c.status === 'active');
  const id = active.id + '-2025-MAIN-1';
  const paper = { id, positions:[
    {position:'1а', status:'missing-key'}, {position:'1б', status:'ambiguous'},
    {position:'2', status:'published', problemId:'existing'}, {position:'3', status:'excluded'},
  ] };
  const register = data.registers.find(r => r.competitionId === active.id);
  for (const r of data.registers) r.papers = [];
  register.papers = [paper, {id:id + '-CLOSED', positions:[]}];
  data.registers.push({competitionId:'OLD', papers:[{id:'OLD-2025', positions:paper.positions}]});
  data.competitions.competitions.push({id:'OLD', status:'closed'});
  data.editions = [];
  data.tracking.closedAliases = { [id + '-CLOSED']:{status:'cancelled'} };
  data.tracking.queue = {
    [id]: {paperId:id, series:active.id, pending:['1а'], positions:[paper.positions[0]]},
    [id + '-B']: {paperId:id + '-B', series:active.id, pending:[], positions:[]},
  };
  const ledger = reports(data).LEDGER.join('\n');
  assert.match(ledger, /\*\*2 papers\*\*.*\*\*2 numbered questions or subparts\*\*/);
  assert.match(ledger, /answer key for the exact paper \| 1 \| 1 \|/);
  assert.match(ledger, /clearer copy or an official correction \| 1 \| 1 \|/);
  assert.match(ledger, /confirm its question numbers \| 1 \| Unknown \|/);
  assert.doesNotMatch(ledger, /OLD-2025|-CLOSED/);
});

test('missing or altered documents, image aliases and unlisted files fail offline', () => {
  const doc = fs.load('sources/documents.json').documents.find(item => !item.relatedDocuments && !item.inert);
  const image = fs.load('assets/manifest.json').assets[0];
  const sample = {locate:fs.locate, files:key => key === 'raw' ? [doc.path] : [image.path]};
  const originals = new Map([[doc.id,doc]]);
  const assets = new Map([[image.id,image]]);
  verifyFiles(sample,originals,assets);
  assert.throws(() => verifyFiles(sample,new Map(),assets),/Unlisted/);
  assert.throws(() => verifyFiles(sample,originals,new Map()),/Unlisted/);
  const wrong = new Map([[doc.id,{...doc,size:doc.size+1}]]);
  assert.throws(() => verifyFiles(sample,wrong,assets),/Damaged/);
  const alias = new Map([...assets,['alias.png',{...image,id:'alias.png',width:1+image.width}]]);
  assert.throws(() => verifyFiles(sample,originals,alias),/alias/);
  assert.equal(sha(readFileSync(fs.locate(doc.path))),doc.id);
});

test('case-sensitive paths and directory boundaries are enforced', () => {
  assert.throws(() => fs.locate('../raw/test.pdf'));
  assert.throws(() => fs.locate('X:/malformed.pdf'));
  assert.throws(() => view('../staged'));
  assert.throws(() => archive({...fs,files:name => name === 'compiled' ? ['compiled/is/2018.json'] : [],
    load:path => fs.load(path.replace('compiled/is','compiled/IS'))}), /Misplaced edition/);
});
