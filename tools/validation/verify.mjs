import { readFileSync } from 'node:fs';
import { archive, counts, sha } from '../archive-data.mjs';
import { reviewScouting, scoutKey } from '../review/scouting.mjs';
import { sourceURL } from '../archive/http.mjs';
import { check, unique, presentation, evidence, reordered } from './content.mjs';
import { schemas } from './schema.mjs';

export function verifyFiles(fs, documents, assets) {
  const raw = new Set(fs.files('raw'));
  const images = new Set(fs.files('assets').filter(name => name !== 'assets/manifest.json'));
  for (const doc of documents.values()) {
    check(doc.id === doc.sha256 && raw.delete(doc.path), 'Unknown or duplicate document ' + doc.path);
    const bytes = readFileSync(fs.locate(doc.path));
    check(bytes.length === doc.size && sha(bytes) === doc.id, 'Damaged original ' + doc.path);
    for (const related of doc.relatedDocuments ?? []) check(documents.has(related), 'Missing attachment ' + related);
    for (const member of doc.members ?? []) check(!/(^\/|\\|(^|\/)\.\.(\/|$)|:)/.test(member.name), 'Invalid member ' + member.name);
    if (/\.html?$/i.test(doc.path)) check(doc.inert, 'HTML must stay inert ' + doc.path);
  }
  check(!raw.size, 'Unlisted source ' + raw.values().next().value);
  const known = new Map();
  for (const asset of assets.values()) {
    const existing = known.get(asset.sha256);
    if (existing) {
      check(['path','size','width','height'].every(k => asset[k] === existing[k]), 'Different bytes for alias ' + asset.id);
      continue;
    }
    check(images.delete(asset.path), 'Missing or duplicate image path ' + asset.path);
    const bytes = readFileSync(fs.locate(asset.path));
    check(bytes.length === asset.size && sha(bytes) === asset.sha256 &&
      bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a' &&
      bytes.readUInt32BE(16) === asset.width && bytes.readUInt32BE(20) === asset.height,
    'Image checksum or dimensions differ ' + asset.path);
    known.set(asset.sha256, asset);
  }
  check(!images.size, 'Unlisted image ' + images.values().next().value);
}

function publicLinks(root) {
  if (!root || typeof root !== 'object') return;
  for (const [k,v] of Object.entries(root)) {
    if (typeof v === 'string') {
      if (/^(url|referrer|mirrorAnswerUrl|questionUrl|keyUrl)$/.test(k)) sourceURL(v);
      if (/[?&](authkey|access_token|sessionid|x-amz-signature)=/i.test(v)) throw Error('Private URL parameter in ' + k);
    } else if (['urls','referrers','checkedUrls'].includes(k)) {
      for (const url of v) sourceURL(url);
    } else publicLinks(v);
  }
}

function reviewState(data, competitions, documents, positions) {
  const websites = unique(data.websites.series,'watch list');
  for (const [id,c] of competitions) {
    check(websites.has(id) === (c.status === 'active'), 'Incorrect monitoring status ' + id);
  }
  for (const [id,site] of websites) {
    const competition = competitions.get(id);
    check(competition && site.collectionIds.every(n => competition.collectionIds.includes(n)) &&
      site.rounds.every(r => competition.rounds.includes(r)), 'Unexpected watch scope ' + id);
    unique(site.pages, 'monitored page', x => scoutKey(id,x.url));
  }
  reviewScouting(data.scouting,data.websites.series);
  const t = data.tracking;
  for (const item of [...data.events.events,...t.unreviewed,...t.archived]) {
    check(websites.has(item.series), 'Unmonitored event or URL ' + item.series);
  }
  for (const s of Object.keys(t.checks)) {
    check(websites.has(s), 'Unknown watch list ' + s);
    for (const u of Object.keys(t.checks[s])) sourceURL(u);
  }
  for (const [id,item] of Object.entries(t.latest)) check(websites.has(id) && item.series === id,'Unknown follow-up ' + id);
  for (const receipt of t.archived) {
    const doc = documents.get(receipt.sha256);
    check(doc?.series.includes(receipt.series) && doc.urls.some(url => scoutKey(receipt.series,url) === scoutKey(receipt.series,receipt.url)),
      'Missing archived source ' + receipt.sha256);
  }
  for (const [id,p] of [...Object.entries(t.queue), ...Object.entries(t.closedAliases)]) {
    check(id === p.paperId && id.startsWith(p.series + '-') && websites.has(p.series) &&
      p.collectionIds.every(g => competitions.get(p.series).collectionIds.includes(g)), 'Invalid follow-up ' + id);
    check(!(t.queue[id] && t.closedAliases[id]) && !!t.closedAliases[id] === (p.status === 'cancelled'), 'Conflicting open and closed identity ' + id);
    const pending = unique(p.positions,'pending position', row => row.position);
    check(p.pending.length === pending.size && new Set(p.pending).size === pending.size && p.pending.every(n => pending.has(n)), 'Queue mismatch ' + id);
    for (const n of p.pending) check(!positions.get(id + '/' + n)?.problemId, 'Published position in queue ' + id + '/' + n);
  }
}

// Match known aliases without changing the source spelling stored in citations.
function locator(url) {
  return decodeURIComponent(sourceURL(url).replace(/^https?:\/\//i,''));
}

export function verify(fs, { checkFiles = true } = {}) {
  const data = archive(fs,schemas(fs));
  publicLinks(data);
  const documents = unique(data.documents.documents,'original');
  const assets = unique(data.assets.assets,'asset');
  const collections = unique(data.collections.collections,'collection');
  const competitions = unique(data.competitions.competitions,'competition');
  const skills = unique(data.classifications.skills,'skill');
  const types = unique(data.classifications.types,'method');
  const responses = unique(data.responseTypes.responses,'response');
  const papers = unique(data.registers.flatMap(r => r.papers),'paper');
  const series = unique(data.registers,'register',r => r.competitionId);
  for (const [id,c] of competitions) {
    check(series.has(id) && c.collectionIds.every(g => collections.has(g)), 'Missing register or collection ' + id);
  }
  for (const doc of documents.values()) {
    check(doc.series.every(id => competitions.has(id)) && doc.urls.length + doc.referrers.length > 0, 'Unknown provenance ' + doc.path);
  }
  const positions = new Map(), expected = new Set();
  for (const [c,r] of series) {
    const competition = competitions.get(c);
    check(competition, 'Unknown competition ' + c);
    for (const p of r.papers) {
      check(p.id.startsWith(c + '-' + p.year + '-') && p.collectionIds.every(id => competition.collectionIds.includes(id)) &&
        competition.rounds.includes(p.roundCode), 'Invalid competition, year, round or collection ' + p.id);
      if (p.date) check(p.date.startsWith(p.year + '-'), 'Wrong event date ' + p.id);
      if (p.period) {
        const {year,start,end} = p.period;
        check(year === p.year && (!start || (start < end && +start.slice(0,4) <= year && +end.slice(0,4) >= year)), 'Invalid period ' + p.id);
      }
      for (const doc of p.documentIds ?? []) check(documents.has(doc), 'Missing original ' + p.id + ' ' + doc);
      for (const row of p.positions) {
        const key = p.id + '/' + row.position;
        check(!positions.has(key),'Duplicate position ' + key);
        positions.set(key,row);
        if (row.problemId) expected.add(key);
      }
    }
  }
  reviewState(data,competitions,documents,positions);
  const problems = unique(data.editions.flatMap(e => e.problems),'problem');
  const primaries = unique(data.editions.flatMap(e => e.appearances.filter(a => a.primary)), 'primary',a => a.problemId);
  const used = new Set();
  for (const e of data.editions) {
    check(competitions.get(e.competitionId)?.status === 'active','Publication outside active series');
    for (const p of e.problems) {
      const first = primaries.get(p.id);
      check(first?.paperId.startsWith(e.competitionId + '-' + e.year + '-') && !first.presentation,'Wrong canonical record ' + p.id);
      check(skills.has(p.type) && p.problemTypes.every(t => types.has(t)) && responses.has(p.responseType),'Unknown classification ' + p.id);
      try { presentation(p,assets,used); } catch (error) { throw Error(p.id + ': ' + error.message); }
    }
    for (const a of e.appearances) {
      const key = a.paperId + '/' + a.position;
      const paper = papers.get(a.paperId), position = positions.get(key), p = problems.get(a.problemId);
      check(a.paperId.startsWith(e.competitionId + '-' + e.year + '-') && (paper?.date || paper?.period), 'Missing edition or event date ' + key);
      check(p && expected.delete(key) && position.problemId === a.problemId && position.status === (a.primary ? 'published' : 'duplicate'),
        'Unregistered or duplicate appearance ' + key);
      for (const citation of a.citations) {
        const refs = citation.documentIds ?? (citation.documentId ? [citation.documentId] : []);
        for (const h of refs) {
          const doc = documents.get(h);
          check(paper.documentIds?.includes(h) && doc?.urls.some(u => locator(u) === locator(citation.url)), 'Citation disagrees with original ' + key);
        }
      }
      try {
        evidence(a,a.presentation ?? p);
        if (a.presentation) {
          check(responses.has(a.presentation.responseType),'Unknown response');
          presentation(a.presentation,assets,used);
          reordered(primaries.get(a.problemId),a,p,a.presentation);
        }
      } catch (error) { throw Error(key + ': ' + error.message); }
    }
  }
  check(!expected.size, 'Missing appearance ' + expected.values().next().value);
  for (const asset of assets.values()) {
    check((asset.usage === 'published') === used.has(asset.id), 'Incorrect asset usage ' + asset.id);
    for (const id of asset.relatedIds ?? []) check(problems.has(id), 'Missing image owner ' + id);
  }
  if (checkFiles) verifyFiles(fs,documents,assets);
  return { data, totals:counts(data) };
}
