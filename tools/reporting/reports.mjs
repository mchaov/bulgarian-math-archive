import { counts } from '../archive-data.mjs';
import { reviewScouting, candidateDocuments } from '../review/scouting.mjs';

const amount = n => n.toLocaleString('en-US');
const line = cells => '| ' + cells.join(' | ') + ' |';
const url = value => '<' + value.replaceAll(' ', '%20').replaceAll('>', '%3E') + '>';
const size = items => new Set(items).size;

export function reports(data) {
  const { tracking, websites, scouting, registers, editions } = data;
  const totals = counts(data);
  const documents = data.documents.documents, assets = data.assets.assets;
  const queue = Object.values(tracking.queue);
  const appearances = editions.flatMap(e => e.appearances);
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
  const header = ['[Archive](../README.md) · [Coverage](COVERAGE.md) · [Follow-up](OUTSTANDING.md)', '',
    'Generated from the current catalogs and research records. Run npm run report after review.', ''];
  const overview = ['# Research overview','',...header,
    amount(totals.problems) + ' distinct problems have ' + amount(totals.appearances) + ' appearances in ' +
    amount(size(appearances.map(a => a.paperId))) + ' published papers. ' + amount(totals.repeats) +
    ' appearances reuse a stable problem ID, including ' + amount(totals.alternatePresentations) + ' with alternate presentations.', '',
    'The archive monitors ' + websites.series.length + ' competitions and has published material for ' +
    size(editions.map(e => e.competitionId)) + '. Closed investigations are retained in the [competition catalog](../catalog/competitions.json).','',
    '## Grading evidence','',
    '| Answer | Explanation | Appearances |','| --- | --- | ---: |'];
  for (const answer of ['official-key','official-solution','best-effort']) {
    for (const solution of ['official-solution','best-effort','unavailable']) {
      const n = appearances.filter(a => a.answerBasis === answer && a.solutionBasis === solution).length;
      if (n) overview.push(line([answer,solution,amount(n)]));
    }
  }
  overview.push('', '## Preserved material', '',
    '- [Document inventory](../sources/documents.json) covers ' + amount(documents.length) + ' unique originals and attachments, with ' +
    amount(documents.reduce((n,d) => n + (d.aliases?.length ?? 1),0)) + ' source paths.',
    '- [Image inventory](../assets/manifest.json) covers ' + amount(assets.length) + ' logical images and ' +
    amount(size(assets.map(a => a.sha256))) + ' unique PNGs. ' + assets.filter(a => a.usage === 'research').length + ' images accompany research only.',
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
    const spans = [];
    for (const y of years) {
      if (spans.at(-1)?.[1] === y - 1) spans.at(-1)[1] = y;
      else spans.push([y,y]);
    }
    coverage.push(line(['['+ id + ' · ' + c.name + '](competitions/' + id + '.md)',c.status,
      '[' + reg.papers.length + '](../sources/papers/' + id + '.json)',
      spans.map(([a,b]) => a === b ? a : a + '–' + b).join(', ') || '—', n('published'),n('duplicate'),n('missing-paper'),
      n('ambiguous'),queue.filter(p => p.series === id).length, tracking.latest[id]?.nextCheck ?? '—']));
  }
  coverage.push('', '## Collections','', 'A shared problem contributes once to each eligible collection. Collection IDs do not imply school grades.',
    '', '| ID | Collection | Distinct problems |','| ---: | --- | ---: |');
  for (const c of data.collections.collections) {
    const ids = appearances.filter(a => papers.get(a.paperId).collectionIds.includes(c.id)).map(a => a.problemId);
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
  return { OVERVIEW:overview, COVERAGE:coverage, OUTSTANDING:todo };
}
