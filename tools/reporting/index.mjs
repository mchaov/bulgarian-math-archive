import { parseArgs } from 'node:util';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { archive, view } from '../archive-data.mjs';
import { main, safe } from '../discovery/session.mjs';
import { reports } from './reports.mjs';

export function runReports(fs, { check = false } = {}) {
  for (const [name, lines] of Object.entries(reports(archive(fs)))) {
    const file = name === 'SUMMARY' ? 'summary.md' : 'research/' + (name.endsWith('.html') ? name : name + '.md');
    const path = safe(fs.stage ?? fs.base, file);
    const content = lines.join('\n').trimEnd() + '\n';
    if (check) {
      if (readFileSync(path, 'utf8') !== content) throw Error('Stale report ' + path + '. Use npm run report.');
    } else {
      mkdirSync(dirname(path), {recursive:true});
      writeFileSync(path, content);
    }
  }
}

if (main(import.meta.url)) {
  const {values} = parseArgs({options:{overlay:{type:'string'},check:{type:'boolean'}}});
  runReports(view(values.overlay), values);
  console.log(values.check ? 'Reports verified' : 'Reports updated');
}
