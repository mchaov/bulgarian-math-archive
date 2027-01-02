import { isDeepStrictEqual } from 'node:util';
import { check, fileHash, json, text } from '../discovery/session.mjs';
import { checks, digest, intact, seal, validateHistory, validateOutcome } from './schema.mjs';
import { board, exists, latest, loadPlan, local, tracked, write } from './store.mjs';
import { checkRun, committed, git, head, sessions } from './proof.mjs';
import { aggregate, compare, liveBank } from './receipts.mjs';
import {
  checkpointPath, evidencePath, inspectStep, prepare, readProof, ready, report, reportPath, stable, stepsFor, verify,
} from './work.mjs';

const statePath = plan => local(plan.id) + '/state.json';
const frozen = active => digest(active.checkpoints);

function stateFor(base, plan, history) {
  const clean = {version:1, planSha256:digest(plan), historySha256:latest(history), acknowledged:false, active:null};
  if (!exists(base,statePath(plan))) return clean;
  const state = json(base,statePath(plan));
  intact(state);
  check(state.version === 1 && state.planSha256 === clean.planSha256, 'Started plan has changed');
  const n = state.historySha256 ? history.findIndex(r => r.sha256 === state.historySha256) + 1 : 0;
  check(!state.historySha256 || n, 'Local state diverges from tracked outcomes');
  if (state.active) {
    const a = state.active;
    check(plan.tasks[n]?.id === a.id && !a.runs.some(run =>
      history.slice(0,n).some(r => r.publications.some(p => p.run === run))), 'Invalid active task or session');
    if (history[n]) {
      // History is the commit point. A crash can leave the board and local state one write behind.
      const r = history[n];
      check(r.before === a.before && r.checkpointsSha256 === frozen(a) &&
        isDeepStrictEqual(a.runs,r.publications.map(p => p.run)), 'Another contributor recorded this active task');
    }
  }
  if (n !== history.length) return clean;
  delete state.sha256;
  return state;
}

function paused(plan, history, state) {
  const last = history.at(-1)?.status;
  return !state.active && !state.acknowledged && history.length < plan.tasks.length &&
    (last === 'partial' && plan.onPartial === 'stop' || last === 'deferred' && plan.onDeferred === 'stop');
}

const describe = task => task && {id:task.id,title:task.title,steps:task.steps.length};
export function status(base, {plan,history}) {
  const state = stateFor(base,plan,history);
  const a = state.active;
  const task = plan.tasks[history.length];
  const last = history.at(-1);
  const file = reportPath(plan.id,'plan');
  let finalMode = 'reconcile';
  if (!task && exists(base,file)) {
    const report = json(base,file);
    intact(report);
    if (report.historySha256 === latest(history) && report.head === head(base)) {
      finalMode = report.drift.length ? 'review' : 'reconciled';
    }
  }
  const mode = !task ? finalMode : paused(plan,history,state) ? 'paused' : !a ? 'ready' :
    a.hold ? 'held' : a.checkpoints.length === task.steps.length ? 'verify' : 'running';
  return {
    id:plan.id, mode, recorded:history.length, remaining:plan.tasks.length-history.length,
    previous:last ? {id:last.id,status:last.status,accomplished:last.summary,commits:last.commits,
      paths:last.paths,checks:last.checks,counts:last.counts,remaining:last.remaining} : null,
    next:describe(task) ?? null,
    active:a && {id:a.id,before:a.before,runs:a.runs,hold:a.hold,done:a.checkpoints.length,
      next:task.steps[a.checkpoints.length]?.id ?? null,brief:local(plan.id) + '/briefs/' + a.id + '.md'},
    publicationRecovery:exists(base,'.work/.publication'),
    pendingChanges:!!git(base,'status','--porcelain','-z'),
  };
}

function save(base, context, state) {
  const {plan,history} = context;
  write(base,statePath(plan),seal(state));
  const result = status(base,context);
  if (state.active) result.fill = prepare(base,plan.id,plan.tasks[history.length],state.active.checkpoints.length);
  const previous = result.previous;
  write(base,local(plan.id) + '/progress.md',[
    '# ' + plan.id + ' — ' + result.mode,'',result.recorded + ' tasks recorded, ' + result.remaining + ' left.',
    ...previous ? ['', '## ' + previous.id + ' — ' + previous.status, '', previous.accomplished, '',
      'Checks passed — ' + previous.checks.join(', '), '',
      ...previous.commits.map(hash => '- ' + hash),
      ...previous.remaining.map(gap => '- ' + gap.step + ' — ' + gap.reason + ' ' + gap.next)] : [],
    '', '## Next', '',result.next ? result.next.id + ' ' + result.next.title : 'Reconcile the plan.',
    '',result.fill ?? '',result.active?.hold ?? '','',
  ].join('\n'));
  return result;
}

function writeBoard(base, {plan,history}) {
  write(base,tracked(plan.id) + '/README.md',board(plan,history));
}

function finish(base, context, state, task, end, result, runChecks) {
  const {plan,history} = context;
  const {active} = state;
  check(active.checkpoints.length === task.steps.length, 'Checkpoint every step first');
  const path = evidencePath(plan.id,task.id);
  const hash = fileHash(base,path);
  const outcome = json(base,path);
  const {facts,details} = report(base,plan.id,task,result);
  details.checkpoints = active.checkpoints;
  details.outcomeSha256 = hash;
  validateOutcome(task,outcome,!!result.paths.length,facts?.pending);
  const {commits,paths,publications} = result;
  const record = seal({
    version:1,id:task.id,planSha256:state.planSha256,previousSha256:latest(history),
    finishedAt:new Date().toISOString(),before:active.before,after:end,commits,paths,publications,
    checks,checkpointsSha256:frozen(active),reportSha256:digest(details),...outcome,counts:details.counts,facts,
  });
  validateHistory(plan,[...history,record]);
  runChecks(base);
  stable(base,plan,history,task,active,end,result);
  check(fileHash(base,path) === hash && isDeepStrictEqual(state,stateFor(base,plan,history)), 'Evidence or state changed');
  const file = tracked(plan.id) + '/history/' + task.id + '.json';
  check(!exists(base,file), 'Outcome already exists');
  write(base,reportPath(plan.id,task.id),details);
  write(base,file,record);
  history.push(record);
  writeBoard(base,context);
  return {...save(base,context,{...state,active:null,historySha256:record.sha256,acknowledged:false}),
    commitTracking:[file,tracked(plan.id) + '/README.md']};
}

export function transition(base, command, id, taskId, arg, runChecks = verify) {
  const context = loadPlan(base,id,command !== 'refresh');
  const {plan,history} = context;
  const state = stateFor(base,plan,history);
  const a = state.active;
  const task = plan.tasks[history.length];
  if (command === 'refresh') {
    writeBoard(base,context);
    return exists(base,statePath(plan)) ? save(base,context,state) : status(base,context);
  }
  check(task && taskId === task.id, 'Wrong task. Check next.');
  if (command === 'hold') {
    check(a && !a.hold && text(arg), 'Hold requires an active task and a reason');
    a.hold = arg;
  } else if (command === 'link') {
    check(a && !a.runs.includes(arg) && !history.some(r => r.publications.some(p => p.run === arg)),
      'Expected an active task and an unused session');
    checkRun(base,task,arg);
    a.runs.push(arg);
  } else {
    const end = ready(base,plan,history);
    if (!a) {
      const pause = paused(plan,history,state);
      if (pause) check(command === 'resume', 'Plan paused after open work. Resume the next task explicitly.');
      else check(command === 'begin', 'Begin the next task before recording work');
      if (!exists(base,statePath(plan))) {
        for (const t of plan.tasks) if (t.source?.kind === 'indexed') stepsFor(base,t);
        runChecks(base);
        check(ready(base,plan,history) === end, 'Changed during setup');
      }
      if (pause) state.acknowledged = true;
      else state.active = {id:task.id,before:end,runs:[],hold:null,checkpoints:[]};
    } else {
      check(command !== 'begin', 'Already running');
      check(!a.hold || command === 'resume', 'Task on hold. Resolve the cause and resume.');
      const result = readProof(base,plan,task,a,end);
      if (command === 'resume') a.hold = null;
      else if (command === 'finish') return finish(base,context,state,task,end,result,runChecks);
      else {
        const step = stepsFor(base,task)[a.checkpoints.length];
        check(command === 'checkpoint' && step && arg === step.id, 'Expected the next checkpoint in order');
        const path = checkpointPath(id,task.id,step.id);
        const sha256 = fileHash(base,path);
        inspectStep(base,id,task,step,result.archives,task.type === 'general' ? null : liveBank(base));
        stable(base,plan,history,task,a,end,result);
        check(sha256 === fileHash(base,path), 'Checkpoint changed during verification');
        a.checkpoints.push({id:arg,head:end,sha256,runs:a.runs.length,publicationsSha256:digest(result.publications)});
      }
    }
  }
  return save(base,context,state);
}

// Check retained local evidence when available. A fresh clone only needs tracked outcomes.
function checkLocal(base, id, task, r) {
  const path = reportPath(id,r.id);
  if (!exists(base,path)) return;
  const details = json(base,path);
  check(digest(details) === r.reportSha256 && digest(details.checkpoints) === r.checkpointsSha256,
    'Changed local report ' + r.id);
  const evidence = evidencePath(id,r.id);
  if (exists(base,evidence)) check(fileHash(base,evidence) === details.outcomeSha256,'Changed outcome ' + r.id);
  for (const step of details.checkpoints) {
    const receipt = checkpointPath(id,r.id,step.id);
    if (exists(base,receipt)) check(fileHash(base,receipt) === step.sha256,'Changed checkpoint ' + step.id);
  }
  const retained = r.publications.filter(p => exists(base,'.work/' + p.run + '/findings.json'));
  if (retained.length) check(isDeepStrictEqual(retained,sessions(base,task,retained.map(p => p.run)).publications),
    'Changed publication evidence ' + r.id);
}

// Re-read live evidence without rewriting any historical decision.
export function reconcile(base, context, runChecks = verify) {
  const {plan,history} = context;
  check(!stateFor(base,plan,history).active, 'Finish the active task first');
  const end = ready(base,plan,history);
  const snapshots = [], current = [], tasks = [];
  let db;
  let previous;
  for (const [i,r] of history.entries()) {
    if (previous) git(base,'merge-base','--is-ancestor',previous,r.before);
    const result = committed(base,plan.tasks[i],r.before,r.after);
    check(isDeepStrictEqual(result,{commits:r.commits,paths:r.paths}), 'Commit mismatch ' + r.id);
    previous = r.after;
    checkLocal(base,plan.id,plan.tasks[i],r);
    const row = {id:r.id,status:r.status,remaining:r.remaining};
    if (r.facts) {
      db ??= liveBank(base);
      const {live,...changes} = compare(db,r.facts);
      snapshots.push(r.facts);
      current.push(live);
      Object.assign(row,changes);
    }
    tasks.push(row);
  }
  runChecks(base);
  check(ready(base,plan,history) === end, 'Changed during reconciliation');
  const drift = tasks.filter(t => t.lost?.length || t.changed?.length).map(t => t.id);
  const result = seal({id:plan.id,head:end,historySha256:latest(history),
    recorded:history.length,remaining:plan.tasks.length-history.length,
    drift, historical:aggregate(snapshots),current:aggregate(current),tasks});
  const file = reportPath(plan.id,'plan');
  write(base,file,result);
  return {...result,report:file};
}
