import test from 'node:test';
import assert from 'node:assert/strict';
import { reports } from '../../tools/reporting/reports.mjs';

test('grading follows each presentation across editions and clears resolved answers', () => {
  const marker = 'No answer available';
  const problems = [{id:'A', answer:marker}, {id:'B', answer:'5'}];
  const keyed = {answerBasis:'official-key', solutionBasis:'unavailable'};
  const pending = {answerBasis:'best-effort', solutionBasis:'unavailable'};
  const editions = [2024,2025].map(year => ({competitionId:'IS', year, problems:[], appearances:[]}));
  editions[0].problems = problems;
  const papers = editions.map(e => ({id:'IS-' + e.year + '-MAIN-1', collectionIds:[1], positions:[]}));
  function add(i, position, problemId, grading, presentation) {
    papers[i].positions.push({position, problemId, status:i ? 'duplicate' : 'published'});
    const a = {paperId:papers[i].id, number:position, position, problemId, primary:i === 0,
      ...grading, presentation, citations:[]};
    editions[i].appearances.push(a);
    return a;
  }
  const primary = add(0,'1','A',pending);
  add(0,'2','B',keyed);
  const inherited = add(1,'3а','A',pending);
  add(1,'3б','A',keyed,{answer:'4'});
  const alternate = add(1,'4','B',pending,{answer:marker});
  const data = {
    editions, registers:[{competitionId:'IS', papers}],
    competitions:{competitions:[{id:'IS',name:'Иван Салабашев',status:'active'}]},
    collections:{collections:[]}, documents:{documents:[]}, assets:{assets:[]},
    websites:{series:[]}, scouting:{version:1, entries:[]}, events:{events:[]},
    tracking:{queue:{},closedAliases:{},checks:{},latest:{},archived:[],unreviewed:[]},
  };
  const first = reports(data);
  assert.ok(first.SUMMARY.includes('| No confirmed answer | 3 | 60.00% |'));
  assert.ok(first.SUMMARY.includes('| Independent best-effort answer | 0 | 0.00% |'));
  assert.ok(first.SUMMARY.includes('| No written explanation | 5 | 100.00% |'));
  assert.ok(first.SUMMARY.includes('| Repeat appearances | 3 |'));
  assert.ok(first.OVERVIEW.includes('| unavailable | unavailable | 3 |'));
  assert.ok(first.OVERVIEW.includes('| official-key | unavailable | 2 |'));
  assert.ok(!first.OVERVIEW.some(line => line.includes('| best-effort | unavailable |')));
  assert.deepEqual(first.LEDGER.filter(line => line.startsWith('| IS-')), [
    '| IS-2024-MAIN-1 | 1 | 1 | A |',
    '| IS-2025-MAIN-1 | 3а | 3а | A |',
    '| IS-2025-MAIN-1 | 4 | 4 | B |',
  ]);
  assert.match(first.LEDGER.join('\n'), /\*\*0 papers\*\*.*\*\*0 numbered questions or subparts\*\*/);
  problems[0].answer = '4';
  for (const a of [primary,inherited,alternate]) Object.assign(a,keyed);
  alternate.presentation.answer = '5';
  const fixed = reports(data);
  assert.ok(fixed.SUMMARY.includes('| No confirmed answer | 0 | 0.00% |'));
  assert.ok(fixed.SUMMARY.includes('| Official answer key | 5 | 100.00% |'));
  assert.ok(fixed.OVERVIEW.includes('| official-key | unavailable | 5 |'));
  assert.ok(!fixed.OVERVIEW.some(line => line.startsWith('| unavailable |')));
  assert.ok(!fixed.LEDGER.includes('## Published questions awaiting answers'));
});

test('summary counts independent explanations separately from answers and videos per appearance', () => {
  const grades = [[55, 2], [12, 4], [3, 5], [2, 1], [4, undefined]];
  const grading = [
    ['official-key', 'best-effort'],
    ['official-solution', 'official-solution'],
    ['best-effort', 'best-effort'],
  ];
  const appearances = grading.map(([answerBasis, solutionBasis], i) => ({
    paperId:'IS-2025', primary:true, problemId:String(i), citations:[], answerBasis, solutionBasis,
    ...(i < 2 && {videoSolution:'https://youtu.be/AbC_dEf-123'}),
  }));
  const data = {
    editions:[{competitionId:'IS', year:2025, appearances, problems:appearances.map(a => ({id:a.problemId, answer:'4'}))}],
    registers:[{competitionId:'IS', papers:[{id:'IS-2025', collectionIds:[55,12,3,4],
      positions:appearances.map((a,i) => ({position:String(i), status:'published', problemId:a.problemId}))}]}],
    competitions:{competitions:[{id:'IS', name:'IS', status:'active'}]},
    collections:{collections:grades.map(([id,schoolGrade]) => ({id, schoolGrade}))},
    documents:{documents:[{aliases:['a','b']}]}, assets:{assets:[{sha256:'same'}, {sha256:'same'}]},
    websites:{series:[]}, scouting:{version:1, entries:[]}, events:{events:[]},
    tracking:{queue:{},closedAliases:{},checks:{},latest:{},archived:[],unreviewed:[]},
  };
  const summary = reports(data).SUMMARY;
  assert.ok(summary.includes('| School grades represented | 2, 4–5 |'));
  assert.ok(summary.includes('| Earliest and latest edition years | 2025 |'));
  assert.ok(summary.includes('| Official answer key | 1 | 33.33% |'));
  assert.ok(summary.includes('| Independent best-effort answer | 1 | 33.33% |'));
  assert.ok(summary.includes('| Independent explanation | 2 | 66.67% |'));
  assert.match(summary.join('\n'), /2 of 3 appearances \(66\.67%\)/);
  assert.ok(summary.includes('| Appearances with a video solution link | 2 |'));
  assert.ok(summary.includes('| [Original documents and attachments](sources/documents.json) | 1 |'));
  assert.ok(summary.includes('| [Unique PNG images](assets/manifest.json) | 1 |'));
});
