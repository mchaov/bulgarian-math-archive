import { parseArgs } from 'node:util';
import { check, main, pretty, root } from '../discovery/session.mjs';
import { create, loadPlan, locked, names, validateAll } from './store.mjs';
import { reconcile, status, transition } from './queue.mjs';
import { stepsFor } from './work.mjs';

const commands = {
  'create': 'PLAN [--from manual|ledger|indexed] [--template general|research|ingestion]',
  'validate': '[PLAN]', 'list': '', 'status': 'PLAN', 'next': 'PLAN', 'show':'PLAN TASK [STEP]',
  'begin':'PLAN TASK', 'link':'PLAN TASK RUN', 'checkpoint':'PLAN TASK STEP', 'hold':'PLAN TASK "reason"',
  'resume':'PLAN TASK', 'finish':'PLAN TASK', 'refresh':'PLAN', 'reconcile':'PLAN', 'follow-up':'PLAN NEW-PLAN',
};

export function execute(base, args, runChecks) {
  const {positionals,values} = parseArgs({args,allowPositionals:true,options:{
    from:{type:'string'},template:{type:'string'},help:{type:'boolean'},
  }});
  const [cmd,id,taskId,arg] = positionals;
  if (!cmd || values.help) return commands;
  check(Object.hasOwn(commands,cmd), 'Unknown command. Run npm run tasks -- --help');
  const required = commands[cmd].split('[')[0].trim().split(' ').filter(Boolean).length;
  const max = ['show','validate'].includes(cmd) ? required+1 : required;
  check(positionals.length > required && positionals.length <= max+1 &&
    (cmd === 'create' || !Object.keys(values).length) &&
    (!values.template || !values.from || values.from === 'manual'), 'Usage: ' + cmd + ' ' + commands[cmd]);
  if (cmd === 'validate') return validateAll(base,id);
  if (cmd === 'list') return names(base).map(name => {
    const {plan,history} = loadPlan(base,name);
    return {id:name,title:plan.title,recorded:history.length,total:plan.tasks.length};
  });
  if (cmd === 'create') return locked(base,id,() => create(base,id,values));
  if (cmd === 'follow-up') return locked(base,taskId,() => create(base,taskId,{},loadPlan(base,id)));
  if (cmd === 'reconcile') return locked(base,id,() => reconcile(base,loadPlan(base,id),runChecks));
  if (['next','status','show'].includes(cmd)) {
    const context = loadPlan(base,id);
    if (cmd === 'show') {
      const t = context.plan.tasks.find(t => t.id === taskId);
      check(t,'Unknown task');
      if (!arg) return {task:t,outcome:context.history.find(r => r.id === taskId)};
      const step = stepsFor(base,t).find(s => s.id === arg);
      check(step,'Unknown step');
      return step;
    }
    const result = status(base,context);
    if (cmd === 'status') return result;
    const task = context.plan.tasks[result.recorded];
    return {mode:result.mode,task:result.next,step:task?.steps[result.active?.done ?? 0],
      instructions:result.active?.hold ?? result.active?.brief,
      pendingChanges:result.pendingChanges,publicationRecovery:result.publicationRecovery};
  }
  return locked(base,id,() => transition(base,cmd,id,taskId,arg,runChecks));
}

if (main(import.meta.url)) {
  try {
    const result = execute(root,process.argv.slice(2));
    process.stdout.write(pretty(result));
    if (result.drift?.length) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
