import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { root, view, sha, json } from '../archive-data.mjs';
import { verify } from '../validation/verify.mjs';
import { schemas } from '../validation/schema.mjs';
import { bundle } from './bundle.mjs';

const {values} = parseArgs({options:{check:{type:'boolean'}}});
const fs = view();
const output = bundle(verify(fs));
schemas(fs)('export',output);
const directory = join(root,'dist');
const file = join(directory,'archive.json');
const bytes = json(output);
if (values.check) {
  if (!existsSync(file) || sha(readFileSync(file)) !== sha(bytes)) throw Error('Export is missing or stale');
} else {
  mkdirSync(directory,{recursive:true});
  const tmp = file + '.' + process.pid + '.tmp';
  writeFileSync(tmp,bytes,{flag:'wx'});
  renameSync(tmp,file);
}
console.log(values.check ? 'Verified' : 'Created','dist/archive.json',output.counts.problems,'problems, payload SHA-256',output.sha256);
