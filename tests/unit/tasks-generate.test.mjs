import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileHash, json, root, save } from '../../tools/discovery/session.mjs';
import { generate, slices, validateSource } from '../../tools/tasks/generate.mjs';

function temporary(t) {
  const base = mkdtempSync(join(tmpdir(), 'task-sources-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  return base;
}

test('ledger freezes each open paper once, with printed order, prior IDs and queue-only evidence', t => {
  const base = temporary(t);
  const a = 'EX-2020-A-1', b = 'EX-2020-A-2', c = 'EX-2020-A-3', d = 'EX-2020-A-4';
  save(base, 'catalog/competitions.json', { competitions: [{ id: 'EX', status: 'active' }, { id: 'OLD', status: 'closed' }] });
  save(base, 'sources/websites.json', { series: [{ id: 'EX', pages: [{ url: 'https://example.org/' }] }] });
  save(base, 'sources/papers/EX.json', { competitionId: 'EX', papers: [
    { id: a, year: 2020, roundCode: 'A', positions: [
      { position: '1', status: 'duplicate', problemId: 'EX-2019-01' },
      { position: '2а', status: 'missing-key' },
      { position: '2б', status: 'missing-paper' },
    ] },
    { id: b, year: 2020, roundCode: 'A', positions: [] },
    { id: 'EX-2020-A-5', year: 2020, roundCode: 'A', positions: [{position:'1', status:'published', problemId:'EX-2020-05'}] },
  ] });
  save(base, 'research/tracking.json', { closedAliases: { [b]: a }, queue: {
    [a]: { series: 'EX', paperId: a, round: 'A', url: 'https://example.org/test#page=1', positions: [
      { position: '2а', status: 'missing-date', keyUrl: 'https://example.org/key?token=omit' },
      { position: '№3', status: 'missing-key', questionUrl: 'https://elsewhere.org/paper' },
    ] },
    [c]: { series: 'EX', paperId: c, round: 'A', period: '10.05.2020', positions: [{ position: '1', status: 'missing-date' }] },
    [d]: { series: 'EX', paperId: d, round: 'A', positions: [] },
    closed: { series: 'OLD', paperId: 'OLD-2000-B', round: 'B', positions: [] },
  } });
  const result = generate(base, 'ledger');
  assert.deepEqual(result, generate(base, 'ledger'));
  for (const { path, sha256 } of result.inputs) assert.equal(fileHash(base, path), sha256);
  const [dates, unknown] = result.tasks;
  assert.deepEqual(result.tasks.map(t => t.source.blocker), ['missing-date', 'unnumbered']);
  assert.deepEqual(dates.steps.map(s => s.paper.paperId), [a, c]);
  assert(dates.scope.includes('compiled/EX/2020.json'));
  assert(!dates.scope.includes('compiled/EX/'));
  assert.equal(unknown.source.year, null);
  assert.equal(unknown.steps[0].paper.positions, null);
  save(base, 'research/tracking.json', { queue: {} });
  const [first] = slices(base, dates);
  assert.deepEqual(first.groups[0], {
    group: a, questions: null, keys: null, video: null, paperId: a, positions: ['1', '2а', '2б', '№3'],
    published: { '1': 'EX-2019-01' }, blockers: ['missing-date', 'missing-key', 'missing-paper'],
    links: ['https://example.org/test#page=1'], documentIds: [],
  });
  dates.steps[0].paper.published['99'] = 'another-id';
  assert.throws(() => validateSource(dates), /Invalid frozen paper/);
});

const index = 'sources/klasirane-resources.json';
test('indexed plans replay every original group, preserving edition labels, aliases and exact video links', () => {
  const { competitions } = json(root, index);
  const { tasks } = generate(root, 'indexed');
  assert.deepEqual(tasks.map(t => t.source.code), competitions.map(c => c.code));
  for (const [i, task] of tasks.entries()) {
    const expected = competitions[i].years.flatMap(y => y.rounds.flatMap(r =>
      r.groups.map(g => JSON.stringify([y.year, r.year_label, r.round, g]))));
    const actual = slices(root, task).flatMap(s => s.groups.map(g => JSON.stringify([s.year, s.year_label, s.round, g])));
    assert.deepEqual(actual.sort(), expected.sort());
  }
  const split = tasks.find(t => t.steps.some(s => s.groupIndices));
  const step = split.steps.find(s => s.groupIndices);
  const seen = new Map();
  validateSource(split, seen);
  assert.throws(() => validateSource({ ...split, steps: [{ ...step, groupIndices: [step.groupIndices[0]] }] }, seen),
    /Overlapping/);
  assert.throws(() => slices(root, { ...split, steps: [{ ...step, groupIndices: [99999] }] }), /Unknown indexed group/);
});

test('unresolved index mappings stay explicit and changed snapshots cannot be replayed', t => {
  const base = temporary(t);
  const [competition] = json(root, index).competitions;
  const [edition] = competition.years;
  const [round] = edition.rounds;
  const [group] = round.groups;
  const site = { id: 'EX', pages: [{ url: competition.url }], rounds: ['A', 'B'] };
  save(base, 'sources/websites.json', { series: [site] });
  const doc = { decision: 'document', year: edition.year, series: 'EX' };
  save(base, 'sources/scouting.json', { entries: [
    { ...doc, url: group.questions, round: 'A' }, { ...doc, url: group.keys, round: 'B' },
  ] });
  const file = join(base, index);
  copyFileSync(join(root, index), file);
  const [task, unmapped] = generate(base, 'indexed').tasks;
  assert.equal(task.source.series, 'EX');
  assert.equal(task.steps[0].targetRound, null);
  assert.equal(unmapped.source.series, null);
  appendFileSync(file, '\n');
  assert.throws(() => generate(base, 'indexed'), /changed Klasirane snapshot/);
  assert.throws(() => slices(base, task), /changed Klasirane snapshot/);
});
