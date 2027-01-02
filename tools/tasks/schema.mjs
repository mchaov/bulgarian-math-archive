import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { isDeepStrictEqual } from 'node:util';
import { sourceURL } from '../archive/http.mjs';
import { check, safe, sha256, workPath } from '../discovery/session.mjs';
import { validateSource } from './generate.mjs';
import { validateFacts } from './receipts.mjs';

export const checks = ['git diff --check', 'npm run verify'];
export const numbered = (prefix, i) => prefix + String(i + 1).padStart(3, '0');
export const digest = value => sha256(JSON.stringify(value));
export const seal = data => ({ ...data, sha256: digest(data) });
export function intact(record) {
  const { sha256, ...data } = record;
  check(sha256 === digest(data), 'Record checksum mismatch');
}

const ajv = addFormats(new Ajv());
const object = (properties, optional = []) => ({
  type: 'object', additionalProperties: false, properties,
  required: Object.keys(properties).filter(k => !optional.includes(k)),
});
const list = (items, minItems = 0, uniqueItems = false) => ({ type: 'array', items, minItems, uniqueItems });
const string = pattern => ({ type: 'string', pattern });
const nullable = schema => ({ anyOf: [schema, {type: 'null'}] });
const line = { ...string('\\S'), maxLength: 2000 };
const strings = list(line, 1, true);
const hash = string('^[a-f0-9]{64}$');
const commit = string('^(?:[a-f0-9]{40}|[a-f0-9]{64})$');
const planId = string('^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$');
const taskId = string('^T[0-9]{3,}$');
const stepId = string('^S[0-9]{3,}$');
const policy = { enum: ['stop', 'continue'] };
const url = nullable({ type: 'string', format: 'uri', pattern: '^https?://' });
const manualSlice = object({
  series: string('^[A-Z]+$'), year: {type: 'integer', minimum: 1800, maximum: 9999},
  targetRound: nullable(line),
  groups: list(object({group: line, questions: url, keys: url, video: url}), 1, true),
});
const task = object({
  id: taskId, title: line, type: {enum: ['general', 'research', 'ingestion']}, purpose: line,
  scope: strings, outputs: strings, criteria: strings, source: {type:'object'},
  steps: list(object({
    id: stepId, title: line, slice: manualSlice, ref: line, paper: {type:'object'},
    targetRound: nullable(line), groupIndices: list({type:'integer', minimum:0}, 1, true),
  }, ['slice', 'ref', 'paper', 'targetRound', 'groupIndices']), 1),
}, ['source']);
const planSchema = ajv.compile(object({
  version: {const:1}, id: planId, title: line, objective: line, onPartial: policy, onDeferred: policy,
  checks: {const:checks}, inputs: list(object({path:line, sha256:hash})), tasks: list(task, 1),
  parent: object({id:planId, historySha256:hash}),
}, ['parent']));
const outcome = {
  status: {enum: ['completed','unchanged','partial','deferred']}, summary: line,
  evidence: list(object({criterion:line, evidence:line}), 1),
  remaining: list(object({step:stepId, reason:line, next:line}), 0, true),
};
const outcomeSchema = ajv.compile(object(outcome));
const historySchema = ajv.compile(object({
  version: {const:1}, id: taskId, planSha256: hash, previousSha256: nullable(hash), sha256: hash,
  finishedAt: {type:'string', format:'date-time'}, before:commit, after:commit,
  commits: list(commit, 0, true), paths:list(line, 0, true),
  publications: list(object({run:line, digest:hash, unchanged:{const:true}}, ['unchanged'])),
  checks: {const:checks}, checkpointsSha256:hash, reportSha256:hash, ...outcome,
  facts:nullable({type:'object'}), counts:nullable({type:'object', additionalProperties:{type:'integer',minimum:0}}),
}));

function validate(schema, value, label) {
  check(schema(value), label + ' ' + ajv.errorsText(schema.errors));
}

export function validId(base, id) {
  check(typeof id === 'string' && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)
    && id !== 'templates' && id.length <= 64, 'Invalid plan id');
  safe(base, 'tasks/' + id);
  return id;
}

function pathCheck(base, path) {
  check(!/^(?:\.work|\.git|node_modules|dist)(?:\/|$)/i.test(path), 'Use a tracked repository path');
  safe(base, path);
}

export function validatePlan(base, plan, id) {
  validate(planSchema, plan, 'Invalid plan');
  check(validId(base, id) === plan.id && plan.parent?.id !== id, 'Incorrect plan directory or parent');
  const inputs = new Set();
  for (const input of plan.inputs) {
    pathCheck(base, input.path);
    check(!inputs.has(input.path), 'Duplicate input');
    inputs.add(input.path);
  }
  const sources = new Map();
  for (const [i,t] of plan.tasks.entries()) {
    check(t.id === numbered('T', i), 'Expected sequential task IDs');
    for (const path of t.scope) {
      pathCheck(base, path.replace(/\/$/, ''));
      const target = path.toLowerCase();
      check(!['tasks/', 'tasks', 'tasks/' + id].includes(target) && !target.startsWith('tasks/' + id + '/'),
        'Keep plan tracking separate from work commits');
    }
    if (t.source) {
      validateSource(t,sources);
      check(inputs.size && (t.source.kind !== 'indexed' || inputs.has('sources/klasirane-resources.json')),
        'Missing generator inputs');
    }
    for (const [j,step] of t.steps.entries()) {
      check(step.id === numbered('S', j), 'Expected sequential checkpoint IDs on ' + t.id);
      if (t.source) {
        check(!step.slice, 'Overridden generator step');
      } else {
        const general = t.type === 'general';
        check(Object.keys(step).length === (general ? 2 : 3) && general === !step.slice, 'Invalid manual step ' + step.id);
        for (const group of step.slice?.groups ?? []) {
          check(group.questions || group.keys, 'Identify at least one source');
          for (const value of [group.questions,group.keys,group.video].filter(Boolean)) {
            sourceURL(value);
          }
        }
      }
    }
  }
}

export const hasGaps = r => ['partial','deferred'].includes(r.status);
export function validateOutcome(t, record, changed, pending = []) {
  validate(outcomeSchema, record, 'Invalid outcome');
  for (const note of [record.summary,...record.evidence.map(e => e.evidence),
    ...record.remaining.flatMap(g => [g.reason,g.next])]) {
    check(!/(?:^|[\s(`])(?:\.work[\\/]|[a-z]:[\\/]|file:|\\\\|\/(?:home|Users|tmp)\/)/i.test(note),
      'Use portable public evidence in tracked outcomes');
    for (const link of note.match(/https?:\/\/[^\s<>]+/gi) ?? []) sourceURL(link);
  }
  check(isDeepStrictEqual(t.criteria, record.evidence.map(x => x.criterion)), 'Supply evidence for each criterion in order');
  check(changed === ['completed','partial'].includes(record.status), 'Outcome does not match committed changes');
  const open = new Set(record.remaining.map(x => x.step));
  check(hasGaps(record) === !!open.size && [...open].every(step => t.steps.some(s => s.id === step))
    && pending.every(step => open.has(step)), 'Document remaining work for every unresolved checkpoint');
}

export function validateHistory(plan, history) {
  const runs = new Set();
  const planSha256 = digest(plan);
  let previous = null;
  for (const [i,r] of history.entries()) {
    validate(historySchema, r, 'Invalid history');
    intact(r);
    const t = plan.tasks[i];
    check(t && r.id === t.id && r.planSha256 === planSha256 && r.previousSha256 === previous,
      'Broken history or altered plan');
    check(r.commits.length ? r.commits.at(-1) === r.after && r.before !== r.after : r.before === r.after,
      'Invalid commit range');
    check(r.paths.every(path => t.scope.some(p => path === p || p.endsWith('/') && path.startsWith(p))),
      'Work outside the permitted scope');
    for (const {run} of r.publications) {
      workPath(run);
      check(!runs.has(run), 'Replayed session');
      runs.add(run);
    }
    const general = t.type === 'general';
    check(general === (r.facts === null) && general === (r.counts === null)
      && (!general || !r.publications.length), 'Incorrect archive evidence');
    if (!general) validateFacts(r.facts,r.counts);
    const {status,summary,evidence,remaining} = r;
    validateOutcome(t, {status,summary,evidence,remaining}, !!r.paths.length, r.facts?.pending);
    previous = r.sha256;
  }
}
