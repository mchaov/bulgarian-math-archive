const amount = n => n.toLocaleString('en-US');
const row = (label, value) => '| ' + label + ' | ' + value + ' |';

function yearSpan(years) {
  if (!years.length) return '—';
  const first = Math.min(...years), last = Math.max(...years);
  return first === last ? String(first) : first + '–' + last;
}

export function archiveSummary({
  totals, publishedPapers, publishedCompetitions, monitoredCompetitions, grades, years,
  grading, needs, uniqueImages, videoAppearances, leads,
}) {
  const answers = {'official-key':0, 'official-solution':0, 'best-effort':0, unavailable:0};
  const solutions = {'official-solution':0, 'best-effort':0, unavailable:0};
  for (const {answer, solution, count} of grading) {
    answers[answer] += count;
    solutions[solution] += count;
  }
  const official = answers['official-key'] + answers['official-solution'];
  const share = count => totals.appearances ? (100 * count / totals.appearances).toFixed(2) + '%' : '—';
  const evidence = (label, count) => '| ' + label + ' | ' + amount(count) + ' | ' + share(count) + ' |';
  const gaps = Object.fromEntries(needs.rows.map(r => [r.status, r.count]));

  return [
    '# Bulgarian Mathematical Archive in numbers', '',
    'The archive preserves competition and exam problems in Bulgarian for students, parents and teachers. Each [published question](compiled/) links back to its sources so contributors can check the original wording and grading.', '',
    '## Archive coverage', '',
    '| Published material | Coverage |', '| --- | ---: |',
    row('Earliest and latest edition years', yearSpan(years)),
    row('School grades represented', grades),
    row('Competitions with published material', amount(publishedCompetitions) + ' of ' + amount(monitoredCompetitions) + ' monitored'),
    row('Editions (competition and year)', amount(totals.editions)),
    row('Papers with published questions', amount(publishedPapers)),
    row('Distinct problems', amount(totals.problems)),
    row('Appearances on papers', amount(totals.appearances)),
    row('Repeat appearances', amount(totals.repeats)), '',
    'Each problem has a stable ID. A problem used on three papers counts as one distinct problem, three appearances and two repeats. Coverage varies by year and competition.', '',
    '## Answers and explanations', '',
    totals.appearances
      ? 'Official keys or solutions support the answers for **' + amount(official) + ' of ' + amount(totals.appearances) + ' appearances (' + share(official) + ')**. Both tables use all published appearances as their denominator.'
      : 'There are no published appearances yet.',
    '', '| Answer source | Appearances | Share |', '| --- | ---: | ---: |',
    evidence('Official answer key', answers['official-key']),
    evidence('Official solution', answers['official-solution']),
    evidence('Independent best-effort answer', answers['best-effort']),
    evidence('No confirmed answer', answers.unavailable), '',
    '| Written explanation | Appearances | Share |', '| --- | ---: | ---: |',
    evidence('Official solution', solutions['official-solution']),
    evidence('Independent explanation', solutions['best-effort']),
    evidence('No written explanation', solutions.unavailable), '',
    'A key can confirm the answer even when the explanation is independent or missing. Exclude `No answer available` from automatic grading.', '',
    '## Preserved resources', '',
    '| Resource | Count |', '| --- | ---: |',
    row('[Original documents and attachments](sources/documents.json)', amount(totals.documents)),
    row('[Unique PNG images](assets/manifest.json)', amount(uniqueImages)),
    row('Appearances with a video solution link', amount(videoAppearances)),
    row('Source leads awaiting review', amount(leads)), '',
    'One video can cover several questions. A source lead may point to material already archived.', '',
    '## Outstanding work', '',
    '| Evidence needed | Numbered questions or subparts |', '| --- | ---: |',
    row('Original wording, choices or figures', amount(gaps['missing-paper'])),
    row('Confirmed date or period', amount(gaps['missing-date'])),
    row('Official answer key', amount(gaps['missing-key'])),
    row('Clarification of ambiguous evidence', amount(gaps.ambiguous)),
    row('**Total unresolved**', '**' + amount(needs.total) + '**'), '',
    'The ledger tracks **' + amount(needs.affected) + ' papers** that need more evidence. It counts each open position once across the registers and review queue, excluding closed investigations and published questions awaiting answers.', '',
    'Papers without confirmed numbering (' + amount(gaps.unnumbered) + ') are excluded from the numbered total. Until the full set of questions is known, an overall completion percentage would be misleading.', '',
    '## Explore and contribute', '',
    'Browse [competition and grade coverage](research/COVERAGE.md) and the [research overview](research/OVERVIEW.md). Choose a task from the [contribution ledger](research/LEDGER.md), [missing statements tracker](research/MISSING.md) or [outstanding research](research/OUTSTANDING.md). See [how to contribute](CONTRIBUTING.md) to submit evidence.', '',
    '<!-- Generated by npm run report. Edit the source records or report generator. -->',
  ];
}
