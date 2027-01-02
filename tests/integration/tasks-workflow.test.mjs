import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileHash, json, root, save, sha256 } from '../../tools/discovery/session.mjs';
import { fixed } from '../../tools/archive-data.mjs';
import { execute } from '../../tools/tasks/index.mjs';
import { git, head } from '../../tools/tasks/proof.mjs';
import { locked } from '../../tools/tasks/store.mjs';

const plan = 'tasks/demo/plan.json';
const board = 'tasks/demo/README.md';
const outcome = 'tasks/demo/history/T001.json';
const local = '.work/tasks/demo/';
const state = local + 'state.json';
const first = local + 'checkpoints/T001/S001.json';

function repo(t, clone) {
  const base = mkdtempSync(join(tmpdir(),'queue-test-'));
  t.after(() => rmSync(base,{recursive:true,force:true}));
  if (clone) git(base,'-c','core.autocrlf=false','clone','-q','--local',clone,'.');
  else {
    git(base,'init','-q');
    writeFileSync(join(base,'.gitignore'),'/.work/\n');
    writeFileSync(join(base,'developer.md'),'# Setup\n');
    cpSync(join(root,'tasks/templates'),join(base,'tasks/templates'),{recursive:true});
  }
  git(base,'config','core.hooksPath','.git/no-hooks');
  git(base,'config','core.autocrlf','false');
  let checks = 0;
  const run = (...args) => execute(base,args,() => checks++);
  const commit = () => {
    git(base,'add','--all');
    git(base,'-c','user.name=Test','-c','user.email=test@example.org','commit','--no-gpg-sign','-qm','Fixture');
  };
  return {base,run,commit,checks:() => checks};
}

function setup(t, policy = 'stop') {
  const fixture = repo(t);
  const {base,run,commit} = fixture;
  run('create','demo','--from','manual');
  const data = json(base,plan);
  const [task] = data.tasks;
  data.onPartial = policy;
  data.onDeferred = policy;
  data.tasks.push({...task,id:'T002',steps:task.steps.slice(0,1)});
  save(base,plan,data);
  run('refresh','demo');
  commit();
  return fixture;
}

function step({base,run}, task, id) {
  const path = local + 'checkpoints/' + task + '/' + id + '.json';
  save(base,path,{step:id,evidence:'Inspected developer.md and ran both commands.'});
  return run('checkpoint','demo',task,id);
}
function document(base, id, status, remaining = []) {
  const path = local + 'evidence/' + id + '.json';
  const evidence = json(base,path).evidence.map(e => ({...e,evidence:'Tested as described in developer.md.'}));
  save(base,path,{status,summary:'Checked the setup section.',evidence,remaining});
}

test('templates, IDs, permitted scope, ordering and exclusive locks protect the plan', t => {
  const {base,run} = repo(t);
  assert.throws(() => run('create','../escape'),/Invalid plan/);
  assert.throws(() => run('create','con'),/Invalid path/);
  run('create','demo');
  const original = json(base,plan);
  assert.equal(run('validate').templates,3);
  assert.throws(() => run('create','demo'),/already exists/);
  assert.throws(() => locked(base,'demo',() => run('refresh','demo')),/locked/);
  const task = original.tasks[0];
  for (const fields of [{id:'T003'},{scope:['../file']},{scope:['tasks/demo/']},{steps:task.steps.toReversed()},
    {criteria:[]},{execute:'arbitrary'}]) {
    save(base,plan,{...original,tasks:[{...task,...fields}]});
    assert.throws(() => run('validate'));
  }
  save(base,plan,original);
  assert.throws(() => run('begin','demo','T001'),/pending/);
});

test('restart between commits, recover a torn finish, hand off through Git and verify no-change', t => {
  const f = setup(t);
  const {base,run,commit} = f;
  const start = head(base);
  assert.throws(() => run('begin','demo','T002'),/Wrong task/);
  assert.throws(() => execute(base,['begin','demo','T001'],() => {throw Error('setup failed');}),/setup failed/);
  assert.equal(run('begin','demo','T001').fill,first);
  assert.equal(f.checks(),1);
  assert.throws(() => run('begin','demo','T001'),/Already running/);
  assert.throws(() => run('checkpoint','demo','T001','S002'),/in order/);
  assert.throws(() => run('checkpoint','demo','T001','S001'),/Document/);
  step(f,'T001','S001');
  assert.throws(() => run('finish','demo','T001'),/every step/);
  writeFileSync(join(base,'developer.md'),'# Updated setup\n');
  run('hold','demo','T001','Review pending changes.');
  assert.throws(() => run('resume','demo','T001'),/pending/);
  commit();
  const end = head(base);
  mkdirSync(join(base,'.work/.publication'));
  assert.throws(() => run('resume','demo','T001'),/publication/);
  rmSync(join(base,'.work/.publication'),{recursive:true});
  assert.equal(run('resume','demo','T001').active.next,'S002');
  step(f,'T001','S002');
  assert.throws(() => run('finish','demo','T001'),/Invalid outcome/);
  document(base,'T001','unchanged');
  assert.throws(() => run('finish','demo','T001'),/committed changes/);
  document(base,'T001','completed');
  const draft = json(base,local+'evidence/T001.json');
  save(base,local+'evidence/T001.json',{...draft,evidence:draft.evidence.slice(1)});
  assert.throws(() => run('finish','demo','T001'),/each criterion/);
  save(base,local+'evidence/T001.json',draft);
  assert.throws(() => execute(base,['finish','demo','T001'],() => {throw Error('failed checks');}),/failed checks/);
  assert.equal(fileHash(base,outcome),null);
  const previous = json(base,state);
  assert.equal(run('finish','demo','T001').next.id,'T002');
  assert.equal(head(base),end);
  assert.equal(json(base,outcome).before,start);
  assert.deepEqual(json(base,outcome).commits,[end]);
  const hash = fileHash(base,outcome);
  save(base,state,previous);
  unlinkSync(join(base,board));
  assert.throws(() => run('validate'),/Stale board/);
  assert.equal(run('refresh','demo').recorded,1);
  assert.equal(fileHash(base,outcome),hash);
  assert.throws(() => run('begin','demo','T002'),/pending/);
  commit();

  const clone = repo(t,base);
  assert.equal(clone.run('validate').validated,1);
  assert.equal(clone.run('next','demo').task.id,'T002');
  clone.run('begin','demo','T002');
  step(clone,'T002','S001');
  document(clone.base,'T002','unchanged');
  clone.run('finish','demo','T002');
  clone.commit();
  assert.equal(clone.run('reconcile','demo').remaining,0);
  assert.equal(clone.checks(),3);
  assert.equal(git(clone.base,'status','--porcelain'),'');
  assert.throws(() => clone.run('finish','demo','T002'),/Wrong task/);
  save(clone.base,outcome,{...json(clone.base,outcome),summary:'Modified'});
  assert.throws(() => clone.run('validate'),/checksum/);
});

test('plans stop or continue after open outcomes and follow-ups keep the original history', t => {
  for (const policy of ['stop','continue']) {
    const f = setup(t,policy);
    const {base,run,commit} = f;
    run('begin','demo','T001');
    step(f,'T001','S001');
    const changed = policy === 'stop';
    if (changed) {
      writeFileSync(join(base,'developer.md'),'# Partial setup\n');
      commit();
    }
    step(f,'T001','S002');
    const status = changed ? 'partial' : 'deferred';
    document(base,'T001',status);
    assert.throws(() => run('finish','demo','T001'),/remaining work/);
    document(base,'T001',status,[{step:'S002',reason:'Missing runtime.',next:'Test with Node 22.'}]);
    run('finish','demo','T001');
    commit();
    const clone = repo(t,base);
    if (policy === 'stop') {
      assert.throws(() => clone.run('begin','demo','T002'),/paused/);
      clone.run('resume','demo','T002');
    }
    clone.run('begin','demo','T002');
    assert.equal(clone.checks(),1);
    const hash = fileHash(base,outcome);
    assert.equal(run('follow-up','demo','next-plan').tasks,1);
    assert.equal(run('validate').validated,2);
    assert.equal(fileHash(base,outcome),hash);
  }
});

test('reject altered receipts, plans, session state and out-of-scope commits before advancing', t => {
  const f = setup(t);
  const {base,run,commit} = f;
  run('begin','demo','T001');
  step(f,'T001','S001');
  const checkpoint = json(base,first);
  save(base,first,{...checkpoint,evidence:'Changed'});
  assert.throws(() => run('resume','demo','T001'),/Changed or missing/);
  save(base,first,checkpoint);
  const current = json(base,state);
  save(base,state,{...current,active:null});
  assert.throws(() => run('status','demo'),/checksum/);
  save(base,state,current);
  const initial = json(base,plan);
  save(base,plan,{...initial,objective:'Changed'});
  assert.throws(() => run('refresh','demo'),/Started plan/);
  save(base,plan,initial);
  writeFileSync(join(base,'outside.md'),'Unrelated\n');
  commit();
  assert.throws(() => run('resume','demo','T001'),/Out of task scope/);
});

test('a generated ledger restarts after publication, requires an open outcome and reconciles later drift', t => {
  const {base,run,commit} = repo(t);
  const values = {
    competitions:{competitions:[{id:'EX',status:'active'}]}, tracking:{closedAliases:{},queue:{}},
    documents:{documents:[]}, assets:{assets:[]}, classifications:{skills:[],types:[]},
    responseTypes:{responses:[]}, websites:{series:[{id:'EX',pages:[]}]},
  };
  for (const [k,[file]] of Object.entries(fixed)) save(base,file,values[k] ?? {});
  const path = 'sources/papers/EX.json';
  const paperId = 'EX-2027-MAIN-1';
  function register(reason) {
    save(base,path,{competitionId:'EX',papers:[{id:paperId,year:2027,roundCode:'MAIN',positions:[
      {position:'1а',status:'missing-key',reason,next:'Check organizer key.'},
    ]}]});
  }
  register('Key missing.');
  run('create','demo','--from','ledger');
  commit();
  run('begin','demo','T001');
  const id = '2027-01-03-01';
  const dir = '.work/' + id + '/';
  save(base,dir + 'findings.json',{id,filters:{series:'EX',year:2027},papers:[],archives:[],checks:[],notes:[],events:[]});
  run('link','demo','T001',id);
  assert.throws(() => run('link','demo','T001',id),/unused/);
  const beforeSha256 = fileHash(base,path), findingsSha256 = fileHash(base,dir + 'findings.json');
  register('Booklet lacks the key.');
  save(base,dir + 'batch.json',{version:1,baseline:sha256('baseline'),findingsSha256,
    files:[{path,beforeSha256,afterSha256:fileHash(base,path)}]});
  const digest = sha256(JSON.stringify([id,fileHash(base,dir + 'batch.json'),findingsSha256]));
  const receipt = {digest,files:1,date:'2027-01-03'};
  save(base,dir + 'publication.json',receipt);
  assert.throws(() => run('resume','demo','T001'),/pending/);
  commit();
  const restart = repo(t,base);
  assert.equal(restart.run('begin','demo','T001').active.before,head(base));
  assert.equal(run('resume','demo','T001').active.next,'S001');
  const checkpoint = json(base,first);
  Object.assign(checkpoint.groups[0],{evidence:'Booklet reviewed.',next:'Find the published key.'});
  save(base,first,checkpoint);
  run('checkpoint','demo','T001','S001');
  document(base,'T001','completed');
  assert.throws(() => run('finish','demo','T001'),/remaining work/);
  document(base,'T001','partial',[{step:'S001',reason:'Missing key.',next:'Check organizer.'}]);
  save(base,dir + 'publication.json',{...receipt,digest:sha256('altered')});
  assert.throws(() => run('finish','demo','T001'),/receipt/);
  save(base,dir + 'publication.json',receipt);
  assert.equal(run('finish','demo','T001').previous.counts.unresolvedPositions,1);
  commit();
  const old = fileHash(base,outcome);
  assert.deepEqual(run('reconcile','demo').drift,[]);
  register('New information.');
  commit();
  const clone = repo(t,base);
  assert.deepEqual(clone.run('reconcile','demo').drift,['T001']);
  assert.equal(fileHash(clone.base,outcome),old);
});
