import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

export function schemas(fs) {
  const ajv = addFormats(new Ajv({ strictRequired: false, strictTypes: false }));
  const files = fs.files('schemas');
  for (const file of files) {
    const definition = fs.load(file);
    if ('schemas/' + definition.$id !== file) throw Error('Incorrect schema identifier in ' + file);
    ajv.addSchema(definition);
  }
  for (const file of files) ajv.getSchema(file.slice('schemas/'.length));
  return (name, data, path = name) => {
    const validate = ajv.getSchema(name + '.schema.json');
    if (!validate(data)) {
      const issues = validate.errors.filter(e => e.instancePath);
      throw Error(path + ' ' + ajv.errorsText(issues.length ? issues : validate.errors));
    }
    if (data.$schema && data.$schema !== '../'.repeat(path.split('/').length - 1) + 'schemas/' + name + '.schema.json') {
      throw Error('Invalid schema link: ' + path);
    }
  };
}
