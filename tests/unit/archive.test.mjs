import { test } from 'node:test';
import assert from 'node:assert/strict';
import { view } from '../../tools/archive-data.mjs';
import { schemas } from '../../tools/validation/schema.mjs';
import { unique, evidence, presentation, reordered } from '../../tools/validation/content.mjs';
import { verifyMath } from '../../tools/validation/math.mjs';

const fs = view();
const validate = schemas(fs);

test('a collection identifier is independent of school grade', () => {
  const c = {id: 42, name: 'Шести клас', kind: 'school', schoolGrade: 6};
  validate('collection', {version:1, collections:[c]});
  assert.throws(() => validate('collection', {version:1, collections:[{...c,schoolGrade:13}]}));
  assert.throws(() => validate('collection', {version:1, collections:[{...c,kind:'competition'}]}));
});

test('schema forbids a single-choice key mixed with a list of accepted choices', () => {
  const p = fs.load('compiled/IS/2018.json').problems.find(p => p.id === 'IS-2018-1-08');
  validate('problem',p);
  assert.throws(() => validate('problem',{...p,acceptedChoices:['А','Б']}));
  assert.throws(() => validate('problem',{...p,choices:[{label:'А'},{label:'Б'}]}));
  assert.throws(() => presentation({...p,correctChoice:'Я',images:[]},new Map(),new Set()),/accepted/);
});

test('an inherited solution and an official letter have independent evidence', () => {
  const a = {citations:[{roles:['question','key','correction']}],answerBasis:'official-key',solutionBasis:'best-effort'};
  evidence(a,{solution:'7 + 9 = 16.'});
  assert.throws(() => evidence(a,{}),/availability/);
  assert.throws(() => evidence({...a,solutionBasis:'official-solution'},{}),/evidence/);
  evidence({...a,solutionBasis:'unavailable'},{});
  assert.throws(() => evidence({...a,answerBasis:'best-effort'},{}),/mismatch/);
  assert.throws(() => unique([{id:'q'},{id:'q'}],'problem'),/Duplicate/);
});

test('choice order and the matching grade label are checked per appearance', () => {
  const p = {choices:[{label:'А',text:'7'},{label:'Б',text:'8'}],correctChoice:'А'};
  const a = {choices:[{label:'Б',text:'7'},{label:'А',text:'8'}],correctChoice:'А'};
  assert.throws(() => reordered({},{},p,a),/Incorrect/);
  reordered({},{},p,{...a,correctChoice:'Б'});
});

test('only ungraded non-choice appearances may omit a verified answer', () => {
  const a = {citations:[{roles:['question']}],answerBasis:'best-effort',solutionBasis:'unavailable'};
  const p = {statement:'Запишете числото.',responseType:'written',answer:'No answer available',images:[]};
  evidence(a,p);
  for (const patch of [
    {statement:' '}, {answer:'7.'}, {answer:'No answer available.'}, {responseType:'choice'},
    {correctChoice:'А'}, {acceptedChoices:['А','Б']}, {choices:[]}, {solution:'7.'}, {solutionSteps:[]},
    {images:[{role:'answer'}]}, {images:[{role:'solution'}]}
  ]) assert.throws(() => evidence(a,{...p,...patch}),/Unavailable answer/);
  for (const role of ['key','solution','correction']) {
    assert.throws(() => evidence({...a,citations:[{roles:['question',role]}]},p));
  }
  const keyed = {...a,answerBasis:'official-key',citations:[{roles:['question','key']}]};
  assert.throws(() => evidence(keyed,p),/marker/);
  evidence(keyed,{...p,answer:'7.'});
  assert.throws(() => evidence({...a,solutionBasis:'best-effort'},p),/marker/);
  assert.throws(() => evidence({...a,solutionBasis:'best-effort'},{...p,answer:'7.'}),/availability/);
});

test('drawings bind to a single existing solution paragraph', () => {
  const i = {role:'solution',assetId:'diagram.png',width:1,height:1};
  const assets = new Map([[i.assetId,{...i,usage:'published'}]]);
  const p = {statement:'Начертайте.', answer:'Вижте чертежа.',solution:'Първо.\n\nВторо.',images:[i]};
  const run = steps => presentation({...p,solutionSteps:steps.map(step => ({step,images:[i.assetId]}))}, assets, new Set());
  run([2]);
  assert.throws(() => run([1,2]),/step image/);
  assert.throws(() => run([3]),/range/);
  assert.throws(() => presentation(p,new Map(),new Set()),/Unknown image/);
});

test('formula validation preserves prose and rejects broken or linked formulas', () => {
  verifyMath('Цена $5. \\(\\frac{3}{2}\\) и \\[ x^2 \\]');
  for (const bad of ['\\(x','\\(x\\]','\\(\\frac{\\)','\\(\\href{https://example.org}{1}\\)']) {
    assert.throws(() => verifyMath(bad));
  }
});

test('collections share a canonical problem while retaining both papers', () => {
  const catalog = fs.load('catalog/collections.json');
  const ids = new Set(catalog.collections.filter(c => c.kind === 'competition').map(c => c.id));
  const groups = new Set();
  for (const c of ['BMO','IMO']) {
    const data = fs.load('compiled/'+c+'/2020.json');
    const a = data.appearances.find(a => a.problemId === 'BMO-2020-SELECTION-01');
    const paper = fs.load('sources/papers/'+c+'.json').papers.find(p => p.id === a.paperId);
    assert.equal(a.primary,c === 'BMO');
    assert.equal(paper.collectionIds.length,1);
    assert.ok(ids.has(paper.collectionIds[0]));
    groups.add(paper.collectionIds[0]);
  }
  assert.equal(groups.size,2);
});
