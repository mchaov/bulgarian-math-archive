import { counts } from '../archive-data.mjs';
import { reviewScouting, candidateDocuments } from '../review/scouting.mjs';
import { NO_ANSWER } from '../validation/content.mjs';
import { missingStatements } from './missing.mjs';
import { archiveSummary } from './summary.mjs';

const amount = n => n.toLocaleString('en-US');
const line = cells => '| ' + cells.join(' | ') + ' |';
const url = value => '<' + value.replaceAll(' ', '%20').replaceAll('>', '%3E') + '>';
const size = items => new Set(items).size;

function ranges(values) {
  const spans = [];
  for (const n of values) {
    if (spans.at(-1)?.[1] === n - 1) spans.at(-1)[1] = n;
    else spans.push([n,n]);
  }
  return spans.map(([a,b]) => a === b ? a : a + '–' + b).join(', ') || '—';
}

// A repeat can supply its own answer or omit one present in the primary edition.
function unansweredPositions(editions, appearances) {
  const missing = new Set();
  for (const edition of editions) {
    for (const p of edition.problems) if (p.answer === NO_ANSWER) missing.add(p.id);
  }
  return new Set(appearances.filter(a => a.presentation
    ? a.presentation.answer === NO_ANSWER : missing.has(a.problemId)));
}

function gradingNeeds(unanswered) {
  if (!unanswered.size) return [];
  return ['', '## Published questions awaiting answers', '',
    'Help verify the answers below. The totals above exclude these published positions (' + amount(unanswered.size) + ').', '',
    '| Paper | Position | Printed number | Problem ID |', '| --- | --- | --- | --- |',
    ...[...unanswered].map(a => line([a.paperId, a.position, a.number, a.problemId]))];
}

// Match the queue to the register by paper and printed position, including subparts.
export function paperIndex({ competitions, registers, tracking }) {
  const active = new Map(competitions.competitions.filter(c => c.status === 'active').map(c => [c.id, c.name]));
  const papers = new Map();
  function record(series, id, paper) {
    if (!active.has(series) || Object.hasOwn(tracking.closedAliases, id)) return;
    if (!papers.has(id)) papers.set(id, {
      id, series, name: active.get(series), period: paper.dateLabel ?? paper.period,
      year: paper.year, round: paper.roundCode ?? paper.round,
      urls: paper.urls, documentIds: paper.documentIds,
      collectionIds: paper.collectionIds, positions: new Map(),
    });
    const rows = papers.get(id).positions;
    for (const row of paper.positions) {
      const previous = rows.get(row.position);
      rows.set(row.position, previous ? { ...previous, ...row } : row);
    }
  }
  for (const register of registers) {
    for (const p of register.papers) record(register.competitionId, p.id, p);
  }
  for (const p of Object.values(tracking.queue)) record(p.series, p.paperId, p);
  return papers;
}

function paperNeeds(papers) {
  const needs = [
    ['missing-paper', 'Find the original wording, choices or diagrams'],
    ['missing-date', 'Confirm the event date or period from an organizer’s notice'],
    ['missing-key', 'Find an official answer key for the exact paper'],
    ['ambiguous', 'Supply a clearer copy or an official correction'],
    ['unnumbered', 'Find a complete paper to confirm its question numbers'],
  ];
  const affected = new Set();
  let total = 0;
  const rows = needs.map(([status, action]) => {
    let count = 0, paperCount = 0, largest = 0, example = '—';
    for (const [id, { series, name, positions }] of papers) {
      const matches = status === 'unnumbered' ? Number(!positions.size)
        : [...positions.values()].filter(row => row.status === status).length;
      if (!matches) continue;
      affected.add(id);
      paperCount++;
      count += matches;
      if (matches > largest) {
        largest = matches;
        example = '[' + name + '](competitions/' + series + '.md) · `' + id + '`';
      }
    }
    if (status !== 'unnumbered') total += count;
    return {status, action, paperCount, count, example};
  });
  return {affected:affected.size, total, rows};
}

function ledgerNeeds({affected, total, rows}) {
  return [
    '**' + amount(affected) + ' papers** need more evidence. The gaps affect **' +
      amount(total) + ' numbered questions or subparts**. Some papers still lack a confirmed list of questions.',
    '', '| What you can help with | Papers | Questions or subparts | Competition brief and example paper ID |',
    '| --- | ---: | ---: | --- |',
    ...rows.map(({action, paperCount, status, count, example}) =>
      line([action, amount(paperCount), status === 'unnumbered' ? 'Unknown' : amount(count), example])), '',
    'A paper can appear in several rows. Each question or subpart counts once per paper, even if both the register and the review queue list it. The totals exclude closed investigations and make no estimate for unknown numbering.',
  ];
}

export function reports(data) {
  const { tracking, websites, scouting, registers, editions } = data;
  const totals = counts(data);
  const documents = data.documents.documents, assets = data.assets.assets;
  const queue = Object.values(tracking.queue);
  const appearances = editions.flatMap(e => e.appearances);
  const unanswered = unansweredPositions(editions, appearances);
  const publishedPapers = size(appearances.map(a => a.paperId));
  const publishedCompetitions = size(editions.map(e => e.competitionId));
  const uniqueImages = size(assets.map(a => a.sha256));
  const papers = new Map(registers.flatMap(r => r.papers.map(p => [p.id,p])));
  const monitored = websites.series.flatMap(s => s.pages.map(p => ({id:s.id, ...p})));
  const unchecked = monitored.filter(p => !tracking.checks[p.id]?.[p.url]);
  const retries = Object.entries(tracking.checks).flatMap(([id,sites]) => Object.entries(sites)
    .filter(([,s]) => s.status !== 'checked' && !s.reviewed).map(([link,s]) => [id,link,s.status]));
  const candidates = candidateDocuments(reviewScouting(scouting,websites.series),{},tracking.archived);
  const numbered = new Set([...papers.values()].flatMap(p => p.positions.map(row => p.id + '/' + row.position)));
  const pending = queue.flatMap(p => p.pending.map(n => p.paperId + '/' + n));
  const overlap = pending.filter(id => numbered.has(id)).length;
  const nextDates = Object.values(tracking.latest).map(item => item.nextCheck).sort();
  const header = ['[Archive](../README.md) · [Contribution ledger](LEDGER.md) · [Coverage](COVERAGE.md) · [Follow-up](OUTSTANDING.md)', '',
    'Generated from the current catalogs and research records. Run npm run report after review.', ''];
  const overview = ['# Research overview','',...header,
    amount(totals.problems) + ' distinct problems have ' + amount(totals.appearances) + ' appearances in ' +
    amount(publishedPapers) + ' published papers. ' + amount(totals.repeats) +
    ' appearances reuse a stable problem ID, including ' + amount(totals.alternatePresentations) + ' with alternate presentations.', '',
    'The archive monitors ' + websites.series.length + ' competitions and has published material for ' +
    publishedCompetitions + '. Closed investigations are retained in the [competition catalog](../catalog/competitions.json).','',
    '## Grading evidence','',
    '| Answer | Explanation | Appearances |','| --- | --- | ---: |'];
  const grading = [];
  for (const answer of ['official-key','official-solution','best-effort']) {
    for (const solution of ['official-solution','best-effort','unavailable']) {
      const n = appearances.filter(a => a.answerBasis === answer && a.solutionBasis === solution && !unanswered.has(a)).length;
      if (n) grading.push({answer, solution, count:n});
    }
  }
  if (unanswered.size) grading.push({answer:'unavailable', solution:'unavailable', count:unanswered.size});
  for (const {answer, solution, count} of grading) overview.push(line([answer,solution,amount(count)]));
  overview.push('', '## Preserved material', '',
    '- [Document inventory](../sources/documents.json) covers ' + amount(documents.length) + ' unique originals and attachments, with ' +
    amount(documents.reduce((n,d) => n + (d.aliases?.length ?? 1),0)) + ' source paths.',
    '- [Image inventory](../assets/manifest.json) covers ' + amount(assets.length) + ' logical images and ' +
    amount(uniqueImages) + ' unique PNGs. ' + assets.filter(a => a.usage === 'research').length + ' images accompany research only.',
    '- [Source decisions](../sources/scouting.json) cover ' + amount(scouting.entries.length) + ' reviewed links. ' +
    amount(tracking.unreviewed.length) + ' discovered leads still await decisions. A lead does not establish a new question.',
    '- [Watch list](../sources/websites.json) includes ' + monitored.length + ' pages. The earliest recorded follow-up date is ' + (nextDates[0] ?? 'undetermined') + '.');
  const coverage = ['# Coverage','',...header,
    'Select the competition for the research brief or the paper count for its register. Primary records are counted once. Repeats belong to their actual editions.',
    '', '| Competition | Status | Papers | Published years | Primary | Repeats | Missing statements | Ambiguous | Queue | Next check |',
    '| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |'];
  for (const c of data.competitions.competitions) {
    const id = c.id;
    const reg = registers.find(r => r.competitionId === id);
    const rows = reg.papers.flatMap(p => p.positions);
    const years = editions.filter(e => e.competitionId === id).map(e => e.year);
    const n = k => amount(rows.filter(p => p.status === k).length);
    coverage.push(line(['['+ id + ' · ' + c.name + '](competitions/' + id + '.md)',c.status,
      '[' + reg.papers.length + '](../sources/papers/' + id + '.json)',
      ranges(years), n('published'),n('duplicate'),n('missing-paper'),
      n('ambiguous'),queue.filter(p => p.series === id).length, tracking.latest[id]?.nextCheck ?? '—']));
  }
  coverage.push('', '## Collections','', 'A shared problem contributes once to each eligible collection. Collection IDs do not imply school grades.',
    '', '| ID | Collection | Distinct problems |','| ---: | --- | ---: |');
  const grades = new Set();
  for (const c of data.collections.collections) {
    const ids = appearances.filter(a => papers.get(a.paperId).collectionIds.includes(c.id)).map(a => a.problemId);
    if (ids.length && c.schoolGrade) grades.add(c.schoolGrade);
    coverage.push(line([c.id,c.name,amount(size(ids))]));
  }
  coverage.push('',amount(totals.memberships) + ' problem and collection pairs across ' + totals.collections + ' collections.');
  const results = new Map();
  for (const a of appearances) for (const c of a.citations) {
    if (!c.match) continue;
    const link = c.url.split('#')[0];
    if (!results.has(link)) results.set(link, { status: c.match, papers:new Set() });
    results.get(link).papers.add(a.paperId);
  }
  const todo = ['# Outstanding research','',...header,
    'The [paper registers](../sources/papers/) identify ' + amount(totals.pendingPositions) + ' unresolved positions and ' +
    totals.unnumbered + ' papers without confirmed numbering. Closed investigations remain documented.',
    '', 'The [review queue](tracking.json) contains ' + queue.length + ' papers and ' + amount(pending.length) +
    ' known positions. Of these, ' + overlap + ' positions also occur in the registers. Do not add these counts together.',
    '', '## Sources to inspect','',
    retries.length + ' checks need a retry or manual review. ' + unchecked.length + ' monitored pages await their first check. See the [event calendar](events.json) for ' + data.events.events.length + ' expected events.', '',
    ...retries.map(([id,link,status]) => '- ' + id + ' · ' + status + ' · ' + url(link)),
    ...unchecked.map(p => '- ' + p.id + ' · initial check · ' + url(p.url)), '',
    '## Queued documents','', ...candidates.map(c => '- ' + c.series + ' · ' + c.year + ' · ' + c.round + ' · ' + url(c.url)),
    '', '## Hosts awaiting approval','',...scouting.entries.filter(s => s.decision === 'needs-approval').map(c => '- '+ c.series + ' · ' + url(c.url)),
    '', '## External citations','',results.size + ' distinct URLs have web-only evidence or lack a confirmed local match. Check the paper and edition before associating an alternate copy.','',
    ...[...results].map(([link,r]) => '- ' + r.status + ' · ' + [...r.papers].join(', ') + ' · ' + url(link)),
    '', '## Pending paper numbers','', 'Use each competition brief to find the source. The [queue](tracking.json) gives the reason and next action for each number.',
    '', '| Paper | State | Pending numbers |','| --- | --- | --- |',
    ...queue.sort((a,b) => a.paperId.localeCompare(b.paperId,'en')).map(p =>
      line(['[' + p.paperId + '](competitions/' + p.series + '.md)',p.status,p.pending.join(', ') || 'Unconfirmed']))];
  const events = data.events.events;
  const announced = events.filter(e => e.status === 'announced').length;
  const index = paperIndex(data);
  const needs = paperNeeds(index);
  const missing = missingStatements(index, data.collections.collections);
  const ledger = ['# Contribution ledger', '',
    'One answer key can help verify an entire paper. Start with an example below or [choose a competition](COVERAGE.md) you know. You can [share a lead](#share-a-lead) without installing any tools.',
    '', '## Where you can help', '',
    'Have a paper or a scan? [Find its missing questions and figures](MISSING.md) and share the source directly from the tracker.',
    '', ...ledgerNeeds(needs), ...gradingNeeds(unanswered),
    '', '## Where open work lives', '',
    '- **Missing or unclear questions.** Look up the paper ID in the [paper registers](../sources/papers/) or the `queue` in [tracking.json](tracking.json). The `reason` and `next` fields explain the gap and what would resolve it. Browse [pending numbers](OUTSTANDING.md#pending-paper-numbers) by competition.',
    '- **Upcoming work.** The [event calendar](events.json) tracks ' + announced + ' announcements and ' +
      (events.length - announced) + ' other follow-ups. Check the [next review dates](COVERAGE.md) and share a new paper, key or correction from the organizer.',
    '- **Source leads.** The [tracking file](tracking.json) holds ' + amount(tracking.unreviewed.length) +
      ' leads under `unreviewed`. Check [past decisions](../sources/scouting.json) before suggesting a link. The follow-up report lists [' +
      (retries.length + unchecked.length) + ' pages to inspect](OUTSTANDING.md#sources-to-inspect) and [' + candidates.length + ' queued documents](OUTSTANDING.md#queued-documents).',
    '- **Published problems.** The [evidence summary](OVERVIEW.md#grading-evidence) shows where an official answer or explanation would help. The [external citations](OUTSTANDING.md#external-citations) list covers ' + results.size + ' URLs without a confirmed local copy.',
    '', '## Share a lead', '',
    '[Open an issue](https://github.com/mchaov/bulgarian-math-archive/issues/new) with the paper ID or competition, year, round, grade and variant. Include the question number, a public link, page number and what the evidence confirms. Leave out personal data and private links.',
    '', 'For changes to the archive, follow the [contribution guide](../CONTRIBUTING.md). The ledger is generated from the records above. Run `npm run report` after review and `npm run verify` to check it.',
  ];
  const summary = archiveSummary({
    totals, publishedPapers, publishedCompetitions, monitoredCompetitions:websites.series.length,
    grades:ranges([...grades].sort((a,b) => a - b)), years:editions.map(e => e.year),
    grading, needs, uniqueImages, videoAppearances:appearances.filter(a => a.videoSolution).length,
    leads:tracking.unreviewed.length,
  });
  return { SUMMARY:summary, OVERVIEW:overview, COVERAGE:coverage, OUTSTANDING:todo, LEDGER:ledger,
    MISSING:missing.markdown, 'MISSING.html':missing.html };
}
