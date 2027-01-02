import { readFileSync } from 'node:fs';
import { sourceURL } from '../archive/http.mjs';
import { klasiraneDigest } from '../archive/klasirane.mjs';
import { check, safe, sha256, text } from '../discovery/session.mjs';
import { paperIndex } from '../reporting/reports.mjs';

const index = 'sources/klasirane-resources.json';
const website = 'sources/websites.json';
const decisions = 'sources/scouting.json';
const tracking = 'research/tracking.json';
const register = series => 'sources/papers/' + series + '.json';
const brief = series => 'research/competitions/' + series + '.md';
const number = i => String(i + 1).padStart(3, '0');
const unique = items => [...new Set(items)];
const goals = {
  'missing-date': 'Confirm the event date or documented period for the exact sitting.',
  'missing-key': 'Find the official key, solution or amendment for each affected group.',
  'missing-paper': 'Recover the original wording, choices, shared instructions and figures.',
  ambiguous: 'Compare the Bulgarian original and organizer corrections for each unclear position.',
  unnumbered: 'Identify the full paper and record printed numbers and subparts from the original.',
};
const priorities = Object.keys(goals);

function scope(series, year) {
  if (!series) return [website, decisions];
  const suffix = series + '/' + (year ? year + '/' : '');
  return [
    register(series), brief(series), 'compiled/' + series + '/' + (year ? year + '.json' : ''),
    'raw/' + suffix, 'raw/shared/', 'assets/' + suffix, 'assets/manifest.json',
    'sources/documents.json', website, decisions, tracking, 'research/events.json',
    'research/OVERVIEW.md', 'research/OUTSTANDING.md', 'research/COVERAGE.md',
    'research/LEDGER.md', 'research/MISSING.md', 'research/MISSING.html', 'summary.md',
  ];
}

// Keep only public leads from the watched hosts. The current scouting decisions
// and the normal review process still determine which links can be archived.
function leads(hosts, urls) {
  return unique(urls.filter(Boolean)).filter(url => {
    try {
      const link = new URL(sourceURL(url));
      return hosts.has(link.hostname) && ![...link.searchParams.keys()].some(k => /^(auth|e)$/i.test(k));
    } catch { return false; }
  });
}

function ledger(load) {
  const competitions = load('catalog/competitions.json');
  const registers = competitions.competitions.filter(c => c.status === 'active').map(c => load(register(c.id)));
  const records = load(tracking);
  const hosts = new Map(load(website).series.map(s => [s.id, new Set(s.pages.map(p => new URL(p.url).hostname))]));
  const groups = new Map();
  for (const p of paperIndex({ competitions, registers, tracking: records }).values()) {
    const { id, series, round: targetRound } = p;
    const rows = [...p.positions.values()];
    const blockers = rows.length ? priorities.filter(k => rows.some(r => r.status === k)) : ['unnumbered'];
    if (!blockers.length) continue;
    // Queue-only records can lack a verified year, even when the ID contains one.
    const years = unique(String(p.period).match(/\b\d{4}\b/g) ?? []);
    const year = p.year ?? (years.length === 1 ? Number(years[0]) : null);
    const blocker = blockers[0];
    const edition = year ?? p.period ?? id;
    const key = JSON.stringify([priorities.indexOf(blocker), series, edition, targetRound]);
    if (!groups.has(key)) groups.set(key, {
      title: [series, edition, targetRound, blocker].join(' · '), type: 'research',
      source: { kind: 'ledger', series, year, targetRound, blocker },
      purpose: goals[blocker] + ' Check ' + brief(series) + ', ' + register(series) + ' and ' + tracking + '.',
      scope: scope(series, year), steps: [],
      outputs: ['Paper evidence and updated research records', 'Verified appearances and regenerated reports where applicable'],
      criteria: [
        'Each assigned paper and position has source evidence or a research gap with a reason and next action.',
        'The register, research queue and compiled records agree, including prior IDs and repeated appearances.',
      ],
    });
    const queue = records.queue[id];
    const links = leads(hosts.get(series) ?? new Set(), [
      ...(p.urls ?? []), queue?.url, ...rows.flatMap(r => [r.questionUrl, r.keyUrl, ...(r.checkedUrls ?? [])]),
    ]);
    const paper = {
      paperId: id, positions: rows.length ? [...p.positions.keys()] : null,
      published: Object.fromEntries(rows.filter(r => r.problemId).map(r => [r.position, r.problemId])),
      blockers, links, documentIds: p.documentIds ?? [],
    };
    const { steps } = groups.get(key);
    steps.push({ id: 'S' + number(steps.length), title: id + ' · ' + blockers.join(', '), paper });
  }
  return [...groups.keys()].sort().map(key => groups.get(key));
}

function indexed(load) {
  const snapshot = load(index);
  const sites = load(website).series;
  const entries = Map.groupBy(load(decisions).entries, e => e.url);
  return snapshot.competitions.map(({ code, name, url, years }, ci) => {
    const pages = new Set([url, ...years.flatMap(y => y.rounds.map(r => r.url))]);
    const matches = sites.filter(s => s.pages.some(p => pages.has(p.url)));
    const site = matches.length === 1 ? matches[0] : null;
    const series = site?.id ?? null;
    const steps = [];
    for (const [yi, { year, rounds }] of years.entries()) {
      for (const [ri, r] of rounds.entries()) {
        const ref = '/competitions/' + ci + '/years/' + yi + '/rounds/' + ri;
        // A provider round can include separate individual, relay and team papers.
        // Both document roles must agree before assigning an archive round.
        const byRound = Map.groupBy(r.groups.keys(), i => {
          const g = r.groups[i];
          const choices = [g.questions, g.keys].filter(Boolean).map(link => {
            const rows = entries.get(link) ?? [];
            const [e] = rows;
            return rows.length === 1 && e.decision === 'document' && e.series === series &&
              e.year === year && site?.rounds.includes(e.round) ? e.round : null;
          });
          return choices.length && unique(choices).length === 1 ? choices[0] : null;
        });
        for (const [targetRound, groupIndices] of byRound) {
          const title = [r.year_label, r.round, targetRound ?? 'Resolve mapping'].join(' · ');
          steps.push({ id: 'S' + number(steps.length), title, ref, targetRound,
            ...(byRound.size > 1 ? { groupIndices } : {}) });
        }
      }
    }
    return {
      title: code + ' · ' + name, type: 'ingestion', source: { kind: 'indexed', series, code, url },
      purpose: series ? 'Check ' + brief(series) + ' and ' + register(series) + ' before processing each listing.'
        : 'Defer the documents until the competition has an approved archive identity.',
      scope: scope(series), steps,
      outputs: ['Originals and document inventory', 'Paper registers, compiled appearances, illustrations and research records'],
      criteria: [
        'Account for every link and ZIP member with extraction evidence or a documented disposition.',
        'Reconcile all printed positions, repeats, grading, figures and exact video links against compiled records.',
        'Record a reason and next action for each unresolved source, paper and position.',
      ],
    };
  });
}

function read(base, path, inputs) {
  const bytes = readFileSync(safe(base, path));
  const hash = sha256(bytes);
  if (path === index) check(hash === klasiraneDigest, 'Review the changed Klasirane snapshot before generating tasks');
  inputs?.push({ path, sha256: hash });
  return JSON.parse(bytes);
}

export function generate(base, from) {
  check(['ledger', 'indexed'].includes(from), 'Unknown task generator');
  const inputs = [];
  const build = from === 'ledger' ? ledger : indexed;
  const tasks = build(path => read(base, path, inputs)).map((task, i) => ({ id: 'T' + number(i), ...task }));
  for (const task of tasks) validateSource(task);
  return { inputs, tasks };
}

const pointer = /^\/competitions\/(0|[1-9]\d*)\/years\/(0|[1-9]\d*)\/rounds\/(0|[1-9]\d*)$/;
const distinct = list => Array.isArray(list) && list.every(text) && unique(list).length === list.length;
const fields = (item, allowed) => Object.keys(item).every(k => allowed.includes(k));

// Validate frozen plans without reading the live register or the local work directory.
export function validateSource({ type, source, steps }, seen = new Map()) {
  const { kind, series } = source;
  const known = typeof series === 'string' && /^[A-Z]+$/.test(series) && series !== 'EKP';
  if (kind === 'ledger') {
    check(type === 'research' && known && text(source.targetRound) && priorities.includes(source.blocker) &&
      fields(source, ['kind', 'series', 'year', 'targetRound', 'blocker']) &&
      (source.year === null || Number.isInteger(source.year) && source.year >= 1000 && source.year <= 9999),
    'Invalid ledger task');
    for (const { paper, ref, groupIndices, targetRound } of steps) {
      check(!ref && !groupIndices && targetRound === undefined && /^[A-Z]+-\d{4}-[A-Za-z0-9-]+$/.test(paper?.paperId) &&
        paper.paperId.startsWith(series + '-') && fields(paper, ['paperId', 'positions', 'published', 'blockers', 'links', 'documentIds']) &&
        !seen.has(paper.paperId), 'Missing, duplicate or unrelated paper');
      const { positions, published, blockers, links, documentIds } = paper;
      check(distinct(blockers) && blockers[0] === source.blocker && blockers.every(k => priorities.includes(k)) &&
        (positions === null ? blockers.length === 1 && blockers[0] === 'unnumbered'
          : distinct(positions) && positions.length && !blockers.includes('unnumbered')) &&
        published && typeof published === 'object' && !Array.isArray(published) &&
        Object.entries(published).every(([pos,id]) => positions?.includes(pos) && text(id)) &&
        distinct(links) && links.every(link => sourceURL(link)) &&
        distinct(documentIds) && documentIds.every(id => /^[a-f0-9]{64}$/.test(id)),
      'Invalid frozen paper ' + paper.paperId);
      seen.set(paper.paperId, true);
    }
    return;
  }
  check(kind === 'indexed' && type === 'ingestion' && (known || series === null) && text(source.code) &&
    fields(source, ['kind', 'series', 'code', 'url']) &&
    sourceURL(source.url).startsWith('https://klasirane.com/competitions/'), 'Invalid indexed task');
  for (const { ref, paper, groupIndices, targetRound } of steps) {
    check(!paper && pointer.test(ref) && (targetRound === null || known && text(targetRound)),
      'Invalid indexed round');
    const indices = seen.get(ref) ?? new Set();
    check(!indices.has('*') && (groupIndices ? groupIndices.length && groupIndices.every((i,j) =>
      Number.isInteger(i) && i >= 0 && !indices.has(i) && (!j || i > groupIndices[j - 1])) : !indices.size),
    'Overlapping or invalid indexed groups');
    for (const i of groupIndices ?? ['*']) indices.add(i);
    seen.set(ref, indices);
  }
}

export function slices(base, task) {
  const { source } = task;
  if (!source) return task.steps.map(({ id, title, slice }) => ({ id, title, ...slice }));
  validateSource(task);
  const { series } = source;
  if (source.kind === 'ledger') {
    return task.steps.map(({ id, title, paper }) => ({
      id, title, series, year: source.year, targetRound: source.targetRound,
      groups: [{ group: paper.paperId, questions: null, keys: null, video: null, ...paper }],
    }));
  }
  const { competitions } = read(base, index);
  return task.steps.map(({ id, title, ref, groupIndices, targetRound }) => {
    const [, ci, yi, ri] = pointer.exec(ref);
    const provider = competitions[ci];
    const edition = provider?.years[yi];
    const round = edition?.rounds[ri];
    check(round && provider.code === source.code && provider.url === source.url, 'Unrelated indexed checkpoint ' + ref);
    const groups = groupIndices ? groupIndices.map(i => round.groups[i]) : round.groups;
    check(groups.every(Boolean), 'Unknown indexed group ' + ref);
    return { id, title, ref, series, year: edition.year, targetRound, ...round, groups };
  });
}
