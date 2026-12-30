import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const json = x => JSON.stringify(x, null, 2) + '\n';

// A review sees only the proposed files and the untouched archive beside them.
export function view(overlay, base = root) {
  const stage = overlay ? resolve(base, overlay) : null;
  if (stage) {
    const name = relative(base, stage).split(sep).join('/');
    if (!/^\.work\/[a-zA-Z0-9_-]+\/staged$/.test(name) ||
        realpathSync(stage) !== join(realpathSync(base), name)) throw Error('Invalid review path');
  }
  function locate(path) {
    if (!path || path.split('/').some(s => !s || s === '..' || s === '.' || /[:\\]/.test(s))) {
      throw Error('Invalid relative path: ' + path);
    }
    if (stage && existsSync(join(stage, path))) return join(stage, path);
    return join(base, path);
  }
  function files(prefix) {
    const names = new Set();
    function visit(dir, key) {
      for (const entry of readdirSync(dir, {withFileTypes: true})) {
        const name = key + '/' + entry.name;
        if (entry.isSymbolicLink()) throw Error('Unexpected link: ' + name);
        if (entry.isDirectory()) visit(join(dir, entry.name), name);
        else if (entry.isFile()) names.add(name);
        else throw Error('Unexpected file type: ' + name);
      }
    }
    for (const parent of [base,stage]) {
      if (!parent || !existsSync(join(parent,prefix))) continue;
      const folder = join(parent,prefix);
      if (lstatSync(folder).isSymbolicLink()) throw Error('Unexpected link: ' + folder);
      visit(folder,prefix);
    }
    return [...names].sort();
  }
  function load(path) {
    const data = readFileSync(locate(path),'utf8');
    try { return JSON.parse(data); }
    catch (error) { throw new Error(path + ': ' + error.message); }
  }
  return { base, stage, locate, files, load };
}

export const fixed = {
  collections: ['catalog/collections.json','collection'],
  competitions: ['catalog/competitions.json','competition'],
  classifications: ['catalog/classifications.json','classification'],
  responseTypes: ['catalog/response-types.json','response'],
  documents: ['sources/documents.json','document'],
  assets: ['assets/manifest.json','asset'],
  websites: ['sources/websites.json','research'],
  scouting: ['sources/scouting.json','research'],
  events: ['research/events.json','research'],
  tracking: ['research/tracking.json','research'],
};

export function archive(fs, validate = () => {}) {
  const load = (path, type) => {
    const data = fs.load(path);
    validate(type, data, path);
    return data;
  };
  const data = Object.fromEntries(Object.entries(fixed).map(([name,[path,type]]) => [name,load(path,type)]));
  data.registers = fs.files('sources/papers').map(path => {
    const r = load(path,'paper');
    if (path !== 'sources/papers/' + r.competitionId + '.json') throw Error('Misplaced register ' + path);
    return r;
  });
  data.editions = fs.files('compiled').map(path => {
    const ed = load(path,'edition');
    if (path !== 'compiled/' + ed.competitionId + '/' + ed.year + '.json') throw Error('Misplaced edition ' + path);
    return ed;
  });
  return data;
}

export function counts(data) {
  const papers = data.registers.flatMap(r => r.papers);
  const positions = papers.flatMap(p => p.positions);
  const groups = new Map(papers.map(p => [p.id, p.collectionIds]));
  const appearances = data.editions.flatMap(e => e.appearances);
  const members = new Set();
  for (const a of appearances) for (const id of groups.get(a.paperId)) members.add(a.problemId + '/' + id);
  return {
    competitions: data.competitions.competitions.length,
    collections: data.collections.collections.length,
    editions: data.editions.length,
    papers: papers.length,
    unnumbered: papers.filter(p => !p.positions.length).length,
    positions: positions.length,
    problems: data.editions.reduce((n,e) => n + e.problems.length,0),
    appearances: appearances.length,
    repeats: appearances.filter(a => !a.primary).length,
    alternatePresentations: appearances.filter(a => a.presentation).length,
    memberships: members.size,
    pendingPositions: positions.length - appearances.length,
    documents: data.documents.documents.length,
    assets: data.assets.assets.length,
  };
}
