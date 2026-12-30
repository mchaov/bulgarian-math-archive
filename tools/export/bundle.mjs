import { sha } from '../archive-data.mjs';

// Each fragment was validated before packaging. Relative schema links belong to
// the source files and would point to the wrong location inside a single file.
const payload = ({ $schema, ...fields }) => fields;

export function bundle({data, totals}) {
  const result = { version:1, language:'bg' };
  for (const key of ['collections','competitions','classifications','responseTypes','documents','assets']) {
    result[key] = payload(data[key]);
  }
  result.registers = data.registers.map(payload);
  result.editions = data.editions.map(payload);
  result.counts = totals;
  result.sha256 = sha(JSON.stringify(result));
  return result;
}
