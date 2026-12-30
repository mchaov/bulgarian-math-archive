import { parseArgs } from 'node:util';
import { view } from '../archive-data.mjs';
import { verify } from './verify.mjs';

const {values} = parseArgs({options:{overlay:{type:'string'}}});
const {totals} = verify(view(values.overlay));
console.log('Archive verified', totals);
