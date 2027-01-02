import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { reports } from '../../tools/reporting/reports.mjs';

const gap = position => ({position, status:'missing-paper', reason:'Липсва условие.', key:'№ ' + position});
const queued = (series, paperId, positions) => ({
  series, paperId, period:'2025', collectionIds:[55], positions, pending:positions.map(p => p.position),
});

function fixture() {
  const papers = [
    {id:'IS-2025-A', dateLabel:'01.12.2025', collectionIds:[55], positions:[
      ...['1','2','3','4а','4б','94–23','&'].map(gap), {position:'5',status:'missing-date'},
    ]},
    {id:'IS-CLOSED', positions:[gap('1')]},
  ];
  const queue = {
    'IS-2025-A':queued('IS','IS-2025-A',[
      {position:'1',status:'missing-paper',reason:'Чертеж <script>1</script> & текст'},
      {position:'4б',status:'missing-key'},
    ]),
    'IS-2025-B':queued('IS','IS-2025-B',[{...gap('1'),reason:'Забрана за копиране.'}]),
    'CH-2025-A':queued('CH','CH-2025-A',[gap('1')]),
  };
  return {
    editions:[], registers:[{competitionId:'IS', papers}, {competitionId:'CH', papers:[]},
      {competitionId:'OLD', papers:[{id:'OLD-2025', positions:[gap('1')]}]}],
    competitions:{competitions:['IS','CH','OLD'].map(id => ({id,name:id,status:id === 'OLD' ? 'closed' : 'active'}))},
    collections:{collections:[{id:55,name:'Четвърти клас',schoolGrade:4}]},
    documents:{documents:[]}, assets:{assets:[]}, websites:{series:[]},
    scouting:{version:1, entries:[]}, events:{events:[]},
    tracking:{queue,closedAliases:{'IS-CLOSED':{}},checks:{},latest:{},archived:[],unreviewed:[]},
  };
}

test('tracker and ledger count the same open positions, including queue overrides and printed labels', () => {
  const data = fixture();
  const summary = reports(data);
  const md = summary.MISSING.join('\n');
  assert.ok(summary.SUMMARY.includes('| Original wording, choices or figures | 8 |'));
  assert.ok(summary.SUMMARY.includes('| Confirmed date or period | 1 |'));
  assert.ok(summary.SUMMARY.includes('| Official answer key | 1 |'));
  assert.ok(summary.SUMMARY.includes('| **Total unresolved** | **10** |'));
  assert.match(summary.LEDGER.join('\n'), /wording, choices or diagrams \| 3 \| 8 \|/);
  assert.match(md, /8 missing questions or subparts across 3 papers/);
  assert.match(md, /01\.12\.2025 \| Grade 4 \| `1–3, 4а, 94–23, &` \| Grading reference only/);
  assert.match(md, /IS-2025-B` \| 2025 \| Grade 4 \| `1` \| Permission to archive/);
  assert.equal(md.match(/\[Share source\]/g).length, 3);
  assert.doesNotMatch(md, /OLD-2025|IS-CLOSED|4б/);

  data.tracking.queue = {};
  data.registers[0].papers[0].positions.forEach(p => { p.status = 'published'; });
  const resolved = reports(data);
  assert.ok(resolved.SUMMARY.includes('| **Total unresolved** | **0** |'));
  assert.ok(resolved.MISSING.includes('No missing statements or figures are currently recorded.'));
  assert.doesNotMatch(resolved['MISSING.html'].join('\n'), /<details |IS-2025-A/);
});

test('summary distinguishes unnumbered papers from known gaps when no questions are published', () => {
  const data = fixture();
  data.registers[0].papers.push({id:'IS-2026', positions:[]});
  data.tracking.queue['IS-2026'] = queued('IS','IS-2026',[]);
  data.tracking.queue['IS-2025-B'].positions[0].status = 'ambiguous';
  const summary = reports(data).SUMMARY.join('\n');
  assert.match(summary, /\| Clarification of ambiguous evidence \| 1 \|/);
  assert.match(summary, /\| \*\*Total unresolved\*\* \| \*\*10\*\* \|/);
  assert.match(summary, /Papers without confirmed numbering \(1\)/);
  assert.match(summary, /\| No confirmed answer \| 0 \| — \|/);
  assert.doesNotMatch(summary, /NaN|Infinity|undefined|\d%/);
});

test('starter list highlights an isolated gap with its original note', () => {
  const data = fixture();
  const paper = data.registers[0].papers[0];
  paper.positions = [{position:'1',status:'published'}, {...gap('2'),reason:'Липсва чертежът.'}];
  delete data.tracking.queue[paper.id];
  const md = reports(data).MISSING.join('\n');
  assert.match(md, /Start with one question · 1 paper with one missing position/);
  assert.match(md, /\(#is\) · № 2 — Липсва чертежът\./);
  paper.positions.push(gap('3'));
  assert.doesNotMatch(reports(data).MISSING.join('\n'), /Start with one question/);
});

test('offline tracker filters by competition, evidence and Bulgarian notes, and resets', async t => {
  const html = reports(fixture())['MISSING.html'].join('\n');
  const {window} = new JSDOM(html, {runScripts:'dangerously'});
  t.after(() => window.close());
  const find = selector => window.document.querySelector(selector);
  const set = (id, value) => {
    find(id).value = value;
    find(id).dispatchEvent(new window.Event('input', {bubbles:true}));
  };
  assert.equal(window.document.scripts.length, 1);
  assert.ok(find('details[data-series="IS"] p').textContent.includes('Чертеж <script>1</script> & текст'));
  assert.equal(find('output').textContent, '8 positions across 3 papers');
  set('#series','IS');
  assert.equal(find('output').textContent, '7 positions across 2 papers');
  set('#kind','Grading reference only');
  assert.equal(find('output').textContent, '6 positions across 1 paper');
  set('#query','чертеж');
  const link = new URL(find('details:not([hidden]) a').href);
  assert.equal(link.pathname, '/mchaov/bulgarian-math-archive/issues/new');
  assert.equal(link.searchParams.get('title'), 'Source for IS-2025-A');
  set('#query','несъществуващ');
  assert.match(find('output').textContent, /No matching papers/);
  assert.equal(find('details:not([hidden])'), null);
  find('form').reset();
  await Promise.resolve();
  assert.equal(find('output').textContent, '8 positions across 3 papers');
});
