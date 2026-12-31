import { readFileSync } from 'node:fs';

const template = readFileSync(new URL('./missing.html', import.meta.url), 'utf8');
const number = n => n.toLocaleString('en-US');
const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const cell = s => escape(s).replaceAll('|', '&#124;').replace(/\s+/g, ' ');
const tableRow = cells => '| ' + cells.join(' | ') + ' |';
const issue = id => 'https://github.com/mchaov/bulgarian-math-archive/issues/new?title=' +
  encodeURIComponent('Source for ' + id);

// Preserve printed order, subparts, relay symbols and identifiers such as 94–23.
function compact(values) {
  const ranges = [];
  for (let i = 0; i < values.length; i++) {
    const start = i;
    while (i + 1 < values.length && /^(0|[1-9]\d*)$/.test(values[i]) &&
      String(Number(values[i]) + 1) === values[i + 1]) i++;
    ranges.push(i > start + 1 ? values[start] + '–' + values[i] : values.slice(start, i + 1).join(', '));
  }
  return ranges.join(', ');
}

// These labels guide contributors. Keep the per-position research notes as the evidence.
function need(rows, gaps) {
  if (gaps.some(g => /забрана за .*копиране|разрешение за включване в архива/iu.test(g.reason))) {
    return 'Permission to archive';
  }
  if (rows.some(r => r.status === 'published' || r.status === 'duplicate')) return 'Incomplete paper';
  if (gaps.every(g => g.key || g.keyUrl)) return 'Grading reference only';
  if (gaps.every(g => /регламентът определя номерата/iu.test(g.reason))) return 'Numbering from regulations';
  return 'Original needed';
}

function markdown(groups, total, count) {
  const lines = [
    '# Missing statements and figures', '',
    '[Contribution ledger](LEDGER.md) · [How to contribute](../CONTRIBUTING.md#give-us-a-lead)', '',
    '**' + number(total) + ' missing questions or subparts across ' + number(count) + ' papers.**', '',
    'Choose a [competition](#competitions) or search for a year or paper ID. A clearer copy of one page may supply a missing diagram or answer choice.', '',
    'For filters and the original Bulgarian research notes, [download the HTML tracker](MISSING.html) using **Download raw file** on GitHub and open it in a browser.', '',
    '1. Match the year, round and group. Check the competition brief for sources already reviewed.',
    '2. Look for the full page with the original wording, choices and diagrams. For **Permission to archive**, share a public link to the reuse terms or an authorized copy.',
    '3. Select **Share source** beside the paper to open a GitHub issue. Add the printed number, public URL and page, and explain what the source confirms. Leave out personal data and private links.', '',
  ];
  const single = groups.flatMap(g => g.papers).filter(p => p.kind === 'Incomplete paper' && p.gaps.length === 1);
  if (single.length) {
    lines.push('<details>', '<summary>Start with one question · ' + single.length +
      (single.length === 1 ? ' paper' : ' papers') + ' with one missing position (notes in Bulgarian)</summary>', '');
    for (const p of single) {
      lines.push('- [`' + cell(p.id) + '`](#' + p.series.toLowerCase() + ') · № ' +
        cell(p.numbers) + ' — ' + cell(p.gaps[0].reason));
    }
    lines.push('', '</details>', '');
  }
  lines.push('## Competitions', '', '| Competition | Papers | Missing positions |', '| --- | ---: | ---: |');
  for (const {series, name, papers, positions} of groups) {
    lines.push(tableRow(['[' + cell(name) + '](#' + series.toLowerCase() + ')', papers.length, number(positions)]));
  }
  if (!count) lines.push('', 'No missing statements or figures are currently recorded.');
  for (const {series, name, papers} of groups) {
    lines.push('', '## ' + series, '', '[' + cell(name) + ' · research brief](competitions/' + series +
      '.md) · [All competitions](#competitions)', '',
      '| Paper ID | Date or period | Audience | Missing positions | Evidence | Contribute |',
      '| --- | --- | --- | --- | --- | --- |');
    for (const p of papers) {
      lines.push(tableRow(['`' + cell(p.id) + '`', cell(p.period), cell(p.audience),
        '`' + p.numbers.replaceAll('|', '\\|') + '`', p.kind, '[Share source](' + issue(p.id) + ')']));
    }
  }
  lines.push('', '## How this list changes', '',
    'Each paper ID and position marked `missing-paper` counts once across the [registers](../sources/papers/) and [review queue](tracking.json). A grading reference can be a key, a score or a worked answer. Papers without confirmed numbering and other blockers are in the [ledger](LEDGER.md).', '',
    'Update the underlying records after review and run `npm run report` to rebuild both views.');
  return lines;
}

function details(p) {
  const notes = Object.entries(Object.groupBy(p.gaps, g => g.reason))
    .map(([reason, rows]) => '<p lang="bg"><b>№ ' + escape(compact(rows.map(r => r.position))) +
      '</b> · ' + escape(reason) + '</p>').join('\n');
  return `<details data-series="${escape(p.series)}" data-kind="${escape(p.kind)}" data-count="${p.gaps.length}">
<summary><span class="count">${p.gaps.length}</span><b>${escape(p.id)}</b> · ${escape(p.name)}
<small>${escape(p.period)} · ${escape(p.audience)} · ${escape(p.kind)} · № ${escape(p.numbers)}</small></summary>
<div>${notes}
<a href="${escape(issue(p.id))}">Share source on GitHub ↗</a></div>
</details>`;
}

function options(papers, field) {
  return Object.entries(Object.groupBy(papers, p => p[field])).map(([key, rows]) => {
    const n = rows.reduce((sum, p) => sum + p.gaps.length, 0);
    const label = field === 'series' ? key + ' · ' + rows[0].name : key;
    return '<option value="' + escape(key) + '">' + escape(label) + ' (' + number(n) + ')</option>';
  }).join('\n');
}

export function missingStatements(index, collections) {
  const audiences = new Map(collections.map(c => [c.id, c.schoolGrade ? String(c.schoolGrade) : c.name]));
  const papers = [];
  for (const p of index.values()) {
    const rows = [...p.positions.values()];
    const gaps = rows.filter(r => r.status === 'missing-paper');
    if (!gaps.length) continue;
    const groups = (p.collectionIds ?? []).map(id => audiences.get(id)).filter(Boolean);
    const grades = groups.length && groups.every(s => /^\d+$/.test(s));
    const audience = grades ? (groups.length === 1 ? 'Grade ' : 'Grades ') + compact(groups) : groups.join(', ');
    papers.push({id:p.id, name:p.name, series:p.series, period:p.period ?? '—', audience:audience || '—',
      gaps, numbers:compact(gaps.map(g => g.position)), kind:need(rows,gaps)});
  }
  papers.sort((a,b) => a.id.localeCompare(b.id, 'en', {numeric:true}));
  const groups = Object.values(Object.groupBy(papers, p => p.series)).map(rows => ({
    series:rows[0].series, name:rows[0].name, papers:rows, positions:rows.reduce((n,p) => n + p.gaps.length, 0),
  })).sort((a,b) => b.positions - a.positions);
  const total = groups.reduce((n,g) => n + g.positions, 0);
  const slots = {
    series:options(papers, 'series'), kinds:options(papers, 'kind'), papers:papers.map(details).join('\n'),
    count:number(papers.length), total:number(total),
  };
  return {
    markdown:markdown(groups, total, papers.length),
    html:template.replace(/\{\{(\w+)\}\}/g, (_, key) => slots[key]).trimEnd().split('\n'),
  };
}
