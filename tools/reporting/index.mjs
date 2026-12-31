import { parseArgs } from 'node:util';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { archive, view } from '../archive-data.mjs';
import { reports } from './reports.mjs';

const {values} = parseArgs({options:{overlay:{type:'string'},check:{type:'boolean'}}});
const fs = view(values.overlay);
const target = join(fs.stage ?? fs.base,'research');
for (const [name,lines] of Object.entries(reports(archive(fs)))) {
  const path = join(target, name.endsWith('.html') ? name : name + '.md');
  const content = lines.join('\n').trimEnd() + '\n';
  if (values.check) {
    if (readFileSync(path,'utf8') !== content) throw Error('Stale report ' + path + '. Use npm run report.');
  } else {
    mkdirSync(target,{recursive:true});
    writeFileSync(path,content);
  }
}
console.log(values.check ? 'Reports verified' : 'Reports updated');
