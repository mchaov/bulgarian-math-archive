import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { archive, view, counts, sha } from '../../tools/archive-data.mjs';
import { bundle } from '../../tools/export/bundle.mjs';
import { reports } from '../../tools/reporting/reports.mjs';
import { verifyFiles } from '../../tools/validation/verify.mjs';
import { schemas } from '../../tools/validation/schema.mjs';

const fs = view();
const validate = schemas(fs);

test('combined data has a reproducible digest and no dependencies on an edition path', () => {
  const full = archive(fs,validate);
  const edition = full.editions.find(ed => ed.competitionId === 'IS' && ed.year === 2018);
  const input = {
    ...full, editions:[edition], registers:full.registers.filter(r => r.competitionId === 'IS'),
    assets:{version:1,assets:[]}, documents:{version:1,documents:[]},
  };
  const make = () => bundle({data:input,totals:counts(input)});
  const first = make();
  validate('export',first);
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
