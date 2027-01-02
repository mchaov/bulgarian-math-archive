import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { check, fileHash, json, text } from '../discovery/session.mjs';
import { slices } from './generate.mjs';
import { auditSlice, liveBank, snapshot, summarize, template } from './receipts.mjs';
import { digest } from './schema.mjs';
import { clean, git, head, proof } from './proof.mjs';
import { blobHashes } from './git.mjs';
import { exists, local, tracked, write } from './store.mjs';

export function verify(base) {
  // A plan cannot supply executable commands or extra shell arguments.
  const options = {cwd:base, stdio:['ignore',2,2]};
  if (process.env.npm_execpath?.endsWith('npm-cli.js')) {
    execFileSync(process.execPath,[process.env.npm_execpath,'run','verify'],options);
  } else if (process.platform === 'win32') {
    execFileSync('cmd.exe',['/d','/c','npm.cmd run verify'],options);
  } else execFileSync('npm',['run','verify'],options);
}

// A restart in a fresh clone may already contain work committed before the first
// outcome. Compare mutable generator inputs to the commit that froze the plan.
function originalInputs(base, plan) {
  const revision = git(base,'log','-1','--format=%H','--',tracked(plan.id) + '/plan.json');
  const files = git(base,'ls-tree','-rz',revision,'--',...plan.inputs.map(i => i.path))
    .split('\0').filter(Boolean).map(row => {
      const [header,path] = row.split('\t');
      const oid = header.split(' ')[2];
      return {path,before:oid,after:oid};
    });
  const hashes = blobHashes(base,files);
  const inputs = new Map(files.map(f => [f.path,hashes.get(f.before)]));
  for (const {path,sha256} of plan.inputs) check(inputs.get(path) === sha256,'Changed input ' + path);
}

export function ready(base, plan, history) {
  check(!exists(base,'.work/.publication'), 'Recover the interrupted publication before proceeding');
  clean(base);
  const dir = tracked(plan.id);
  const last = history.at(-1);
  git(base,'ls-files','--error-unmatch','--',dir + '/plan.json',dir + '/README.md',
    ...(last ? [dir + '/history/' + last.id + '.json'] : []));
  if (last) git(base,'merge-base','--is-ancestor',last.after,'HEAD');
  const generated = plan.tasks.some(t => t.source);
  if (generated && !plan.parent && !exists(base,local(plan.id) + '/state.json')) originalInputs(base,plan);
  for (const {path,sha256} of plan.inputs) {
    if (generated && /^(?:catalog\/competitions|sources\/(?:papers\/[A-Z]+|websites|scouting)|research\/tracking)\.json$/.test(path)) continue;
    check(fileHash(base,path) === sha256, 'Changed input ' + path);
  }
  return head(base);
}

export const checkpointPath = (id, task, step) => local(id) + '/checkpoints/' + task + '/' + step + '.json';
export const evidencePath = (id, task) => local(id) + '/evidence/' + task + '.json';
export const reportPath = (id, task) => local(id) + '/reconciliation/' + task + '.json';

export const stepsFor = slices;

export function prepare(base, id, task, index) {
  const steps = stepsFor(base,task);
  const step = steps[index];
  const file = step ? checkpointPath(id,task.id,step.id) : evidencePath(id,task.id);
  if (!exists(base,file)) {
    const outcome = {status:'',summary:'',evidence:task.criteria.map(criterion => ({criterion,evidence:''})),remaining:[]};
    write(base,file,!step ? outcome : task.type === 'general' ? {step:step.id,evidence:''} : template(step));
  }
  const workflow = task.type === 'general' ? [] : [
    '1. Inspect the current register, research, original sources and existing compiled appearances.',
    '2. Archive or reuse eligible documents. List every file and ZIP member. Preserve video URLs without fetching them.',
    '3. Extract each paper with page locators, printed numbers, subparts and required illustrations.',
    '4. Transcribe, classify, check citations, grading, repeated problems and visual accuracy. Document gaps.',
    '5. Review and publish separately under the repository approval rules. Link sessions and commit work separately.',
    '6. Check actual outputs against the original and complete the receipt for this step.',
  ];

  write(base,local(id) + '/briefs/' + task.id + '.md', [
    '# ' + task.id + ' ' + task.title, '', task.purpose, '', '## Permitted changes', '',
    ...task.scope.map(p => '- ' + p), '', '## Steps', '',
    ...steps.map((s,i) => '- [' + (i < index ? 'x' : ' ') + '] ' + s.id + ' ' + s.title),
    '',...workflow,'','## Expected outputs','',...task.outputs.map(o => '- ' + o),
    '', '## Acceptance', '', ...task.criteria.map(c => '- ' + c), '',
    'Complete ' + file + ' and run ' + (step ? 'checkpoint ' + id + ' ' + task.id + ' ' + step.id : 'finish ' + id + ' ' + task.id) + '.',
    ...step && step.groups ? ['', '## Current inputs', '', '~~~json', JSON.stringify(step,null,2), '~~~'] : [], '',
  ].join('\n'));
  return file;
}

export function readProof(base, plan, task, active, end) {
  const result = proof(base,task,active.before,end,active.runs);
  const commits = [active.before,...result.commits];
  let at = 0;
  for (const [i,c] of active.checkpoints.entries()) {
    const step = task.steps[i];
    check(step && c.id === step.id && fileHash(base,checkpointPath(plan.id,task.id,c.id)) === c.sha256,
      'Changed or missing checkpoint ' + c.id);
    at = commits.indexOf(c.head,at);
    check(at >= 0 && c.runs <= result.publications.length &&
      digest(result.publications.slice(0,c.runs)) === c.publicationsSha256, 'Changed checkpoint commit or linked session');
  }
  return result;
}

export function inspectStep(base, id, task, step, archives, db) {
  const receipt = json(base,checkpointPath(id,task.id,step.id));
  if (task.type !== 'general') return auditSlice(db,step,receipt,archives);
  check(receipt.step === step.id && text(receipt.evidence), 'Document the work for ' + step.id);
  return [];
}

export function report(base, id, task, result) {
  const db = task.type === 'general' ? null : liveBank(base);
  const groups = stepsFor(base,task).flatMap(step => inspectStep(base,id,task,step,result.archives,db));
  const summary = db ? summarize(groups,result.actions,result.archives) : {counts:null};
  const facts = db ? snapshot(groups) : null;
  return {facts, details:{...summary, groups, paths:result.paths, commits:result.commits, publications:result.publications}};
}

// Check after running the tests as well. A failed or racing check must never advance a plan.
export function stable(base, plan, history, task, active, end, result) {
  check(ready(base,plan,history) === end &&
    isDeepStrictEqual(result,readProof(base,plan,task,active,end)), 'Work changed during verification');
}
