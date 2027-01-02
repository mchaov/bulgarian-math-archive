import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { check, json, pretty, safe } from '../discovery/session.mjs';
import { generate } from './generate.mjs';
import { checks, digest, hasGaps, numbered, validatePlan, validateHistory, validId } from './schema.mjs';

export const local = id => '.work/tasks/' + id;
export const tracked = id => 'tasks/' + id;
export const latest = history => history.at(-1)?.sha256 ?? null;
export const exists = (base, path) => existsSync(safe(base, path));
const read = (base, path) => readFileSync(safe(base, path), 'utf8');
const entries = (base, path) => exists(base, path) ? readdirSync(safe(base,path)).sort() : [];

// State and history are authoritative. Markdown is always reconstructible.
export function write(base, path, value) {
  const file = safe(base, path);
  mkdirSync(dirname(file), {recursive:true});
  const tmp = file + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, typeof value === 'string' ? value : pretty(value), {flag:'wx',flush:true});
  for (let attempt = 0;; attempt++) {
    try { renameSync(tmp, file); return; }
    catch (err) {
      if (process.platform !== 'win32' || attempt >= 6 || !['EPERM','EBUSY','EACCES'].includes(err.code)) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,25 * 2 ** attempt);
    }
  }
}

export function locked(base, id, action) {
  const file = safe(base, local(validId(base, id)) + '/lock');
  mkdirSync(dirname(file), {recursive:true});
  try {
    writeFileSync(file, pretty({pid:process.pid, since:new Date().toISOString()}), {flag:'wx'});
  } catch (e) {
    if (e.code === 'EEXIST') throw Error('Plan locked. Inspect ' + file + ' before recovery.');
    throw e;
  }
  try { return action(); }
  finally { unlinkSync(file); }
}

const cell = value => value.replaceAll('|','\\|').replace(/[\r\n]+/g,' ').replaceAll('<','&lt;');
export function board(plan, history) {
  const open = history.filter(hasGaps);
  const next = plan.tasks[history.length];
  const lines = [
    '# ' + cell(plan.title), '', plan.objective, '',
    'Generated from [plan.json](plan.json) and recorded outcomes. See the [workflow](../README.md).', '',
    ...plan.parent ? ['See the [parent plan](../' + plan.parent.id + '/README.md#follow-up) for outstanding work.', ''] : [],
    history.length + ' of ' + plan.tasks.length + ' tasks recorded. ' + open.length + ' need follow-up.',
    next ? 'Next task is ' + next.id + '. Check local status before starting.' : 'Run final reconciliation.', '',
    'After partial work, ' + plan.onPartial + '. After a deferral, ' + plan.onDeferred + '.', '',
    '| Task | Title | Steps | Outcome | Handoff |', '| --- | --- | ---: | --- | --- |',
  ];
  for (const [i,t] of plan.tasks.entries()) {
    const r = history[i];
    const status = r ? '[' + r.status + '](history/' + t.id + '.json)' : 'pending';
    lines.push('| ' + [t.id,cell(t.title),t.steps.length,status,r ? cell(r.summary) : ''].join(' | ') + ' |');
  }
  if (open.length) {
    lines.push('', '## Follow-up', '');
    for (const r of open) for (const gap of r.remaining) {
      lines.push('- ' + r.id + ' ' + gap.step + ' — ' + cell(gap.reason) + ' ' + cell(gap.next));
    }
  }
  return lines.join('\n') + '\n';
}

export function loadPlan(base, id, fresh = true) {
  const path = tracked(validId(base,id));
  const plan = json(base, path + '/plan.json');
  validatePlan(base, plan, id);
  const files = entries(base, path + '/history').filter(name => !name.endsWith('.tmp'));
  const history = files.map((_,i) => {
    const name = numbered('T',i) + '.json';
    check(files.includes(name), 'Unexpected or missing history file ' + name);
    return json(base,path + '/history/' + name);
  });
  validateHistory(plan, history);
  if (fresh) check(exists(base,path + '/README.md') && read(base,path + '/README.md') === board(plan,history),
    'Stale board. Run tasks refresh ' + id);
  return {plan,history};
}

export const names = base => entries(base,'tasks').filter(name => !['README.md','templates'].includes(name));
export function validateAll(base, only) {
  const plans = new Map((only ? [only] : names(base)).map(id => [id,loadPlan(base,id)]));
  for (const {plan} of plans.values()) {
    if (!plan.parent) continue;
    const {id,historySha256} = plan.parent;
    const parent = plans.get(id) ?? loadPlan(base,id);
    check(parent.history.some(r => r.sha256 === historySha256), 'Missing parent outcome');
  }
  for (const type of ['general','research','ingestion']) {
    const template = manual(base,type);
    check(template.type === type, 'Wrong task template type');
    validatePlan(base, draft('example', [template]), 'example');
  }
  return {validated:plans.size, templates:3};
}

const draft = (id, tasks, inputs = []) => ({
  version:1, id, title:tasks.length === 1 ? tasks[0].title : id,
  objective:tasks[0]?.purpose, onPartial:'stop', onDeferred:'stop', checks, inputs, tasks,
});

function manual(base, type) {
  check(['general','ingestion','research'].includes(type), 'Unknown template');
  return json(base,'tasks/templates/' + type + '.json');
}

export function create(base, id, {from = 'manual', template = 'general'} = {}, parent) {
  validId(base,id);
  check(!exists(base,tracked(id)) && !exists(base,local(id) + '/state.json'), 'Plan already exists');
  let plan;
  if (parent) {
    const {plan:original,history} = parent;
    const tasks = [];
    for (const [i,r] of history.entries()) {
      if (!hasGaps(r)) continue;
      const task = original.tasks[i];
      const steps = task.steps.filter(s => task.type === 'general' || r.remaining.some(x => s.id === x.step))
        .map((s,j) => ({...s,id:numbered('S',j)}));
      tasks.push({...task, id:numbered('T',tasks.length), steps, title:r.id + ' — ' + task.title});
    }
    check(tasks.length, 'No recorded open work');
    plan = {...original, id, tasks, title:'Follow-up for ' + original.id,
      parent:{id:original.id,historySha256:latest(history)}};
  } else {
    check(['manual','ledger','indexed'].includes(from), 'Choose manual, ledger or indexed');
    const {tasks,inputs} = from === 'manual' ? {tasks:[manual(base,template)]} : generate(base,from);
    check(tasks.length, 'No tasks found');
    plan = draft(id,tasks,inputs);
    if (from === 'ledger') plan.objective = 'Resolve open papers in the contribution ledger and account for every position.';
    if (from === 'indexed') plan.objective = 'Archive and compile the approved index by competition, edition and round.';
  }
  validatePlan(base,plan,id);
  write(base,tracked(id) + '/plan.json',plan);
  write(base,tracked(id) + '/README.md',board(plan,[]));
  return {id,tasks:plan.tasks.length,steps:plan.tasks.reduce((n,t) => n + t.steps.length,0),
    planSha256:digest(plan), edit:tracked(id) + '/plan.json'};
}
