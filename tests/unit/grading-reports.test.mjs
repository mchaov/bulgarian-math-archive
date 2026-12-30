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
  assert.ok(fixed.OVERVIEW.includes('| official-key | unavailable | 5 |'));
  assert.ok(!fixed.OVERVIEW.some(line => line.startsWith('| unavailable |')));
  assert.ok(!fixed.LEDGER.includes('## Published questions awaiting answers'));
});
